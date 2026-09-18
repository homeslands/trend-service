import { Inject, Injectable, Logger } from '@nestjs/common';
import { DataSource, IsNull } from 'typeorm';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { v4 as uuidv4 } from 'uuid';
import { WINSTON_MODULE_NEST_PROVIDER } from 'nest-winston';
import { randomBytes, createHash } from 'crypto';
import { ConfigService } from '@nestjs/config';

import { SharedRedisService } from 'src/shared/redis/shared-redis.service';
import { UserUtils } from 'src/user/user.utils';

import { Order } from 'src/order/order.entity';
import { User } from 'src/user/user.entity';

import { GenerateQrPaymentResponseDto } from './qr-payment.dto';
import { QrPaymentException } from './qr-payment.exception';
import { QrPaymentValidation } from './qr-payment.validation';
import { CurrentUserDto } from 'src/user/user.dto';
import { SharedPointTransactionService } from 'src/shared/services/shared-point-transaction.service';
import { Balance } from 'src/gift-card-modules/balance/entities/balance.entity';
import { BalanceException } from 'src/gift-card-modules/balance/balance.exception';
import { BalanceValidation } from 'src/gift-card-modules/balance/balance.validation';
import {
  PointTransactionObjectTypeEnum,
  PointTransactionTypeEnum,
} from 'src/gift-card-modules/point-transaction/entities/point-transaction.enum';
import { CreatePointTransactionDto } from 'src/gift-card-modules/point-transaction/dto/create-point-transaction.dto';
import { CurrencyUtil } from 'src/shared/utils/currency.util';
import { checkActiveUser } from 'src/auth/auth.utils';
import { Payment } from 'src/payment/entity/payment.entity';
import {
  PaymentAction,
  PaymentMethod,
  PaymentStatus,
} from 'src/payment/payment.constants';
import { OrderStatus } from 'src/order/order.constants';
import { BranchException } from 'src/branch/branch.exception';
import { BranchValidation } from 'src/branch/branch.validation';
import { PointPaymentQr } from './entity/point-payment-qr.entity';
import { PointPaymentQrStatus } from './qr-payment.constants';
import {
  PointPaymentQrInfoResponseDto,
  PointPaymentQrResponseDto,
} from './qr-payment.dto';
import { QrCodeService } from 'src/qr-code/qr-code.service';
import {
  buildPointPaymentQrPayload,
  parsePointPaymentQrPayload,
  PointPaymentQrPayload,
} from './point-payment-qr.payload';

@Injectable()
export class QrPaymentService {
  constructor(
    @Inject(WINSTON_MODULE_NEST_PROVIDER)
    private readonly logger: Logger,
    private readonly sharedRedisService: SharedRedisService,
    private readonly userUtils: UserUtils,
    private readonly configService: ConfigService,
    private readonly dataSource: DataSource,
    private readonly sharedPointTransactionService: SharedPointTransactionService,
    private readonly eventEmitter: EventEmitter2,
    private readonly qrCodeService: QrCodeService,
  ) {}

  async generate(
    currentUser: CurrentUserDto,
  ): Promise<GenerateQrPaymentResponseDto> {
    const context = `${QrPaymentService.name}.${this.generate.name}`;

    const user = await this.userUtils.getUser({
      where: { id: currentUser.userId ?? IsNull() },
    });
    const userSlug = user.slug;

    // Generate token
    const rawToken = randomBytes(32).toString('hex');
    const hashedToken = createHash('sha256').update(rawToken).digest('hex');

    // Invalidate old QR if exists
    const oldHash = await this.sharedRedisService.get(`qr:active:${userSlug}`);
    if (oldHash) {
      await this.sharedRedisService.del(`qr:token:${oldHash}`);
    }

    const qrTokenTtl = this.configService.get<number>('QR_TOKEN_TTL');
    const qrActiveTtl = this.configService.get<number>('QR_ACTIVE_TTL');

    // Store new token
    await this.sharedRedisService.set(
      `qr:token:${hashedToken}`,
      userSlug,
      Number(qrTokenTtl),
    );
    await this.sharedRedisService.set(
      `qr:active:${userSlug}`,
      hashedToken,
      Number(qrActiveTtl),
    );

    const expiresAt = new Date(
      Date.now() + Number(qrTokenTtl) * 1000,
    ).toISOString();

    this.logger.log(`QR token generated for user ${userSlug}`, context);

    return { token: rawToken, expiresAt };
  }

  /**
   * Internal helper called by PaymentService.initiate when dto.qrToken is set.
   * Performs ONLY QR-specific authentication. Does NOT repeat checks already
   * done by initiate (order existence, status, payment, voucher, …) or
   * pointStrategy.process (balance).
   *
   * Steps:
   *  1. Hash token + lookup Redis qr:token:{hash}        → QR_TOKEN_INVALID
   *  2. Atomic DEL the token (one-time use)              → QR_TOKEN_ALREADY_USED
   *  3. Check idempotency key qr:idempotent:{order}:{h}  → QR_TOKEN_ALREADY_USED
   *  4. Resolve customer from userSlug stored in Redis
   *  5. Validate order.owner === customer                → QR_OWNER_MISMATCH
   *  6. Validate staff branch === order branch           → FORBIDDEN_BRANCH
   *
   * @returns the customer (User) resolved from the QR token
   */
  async verify(
    token: string,
    order: Order,
    currentUser: CurrentUserDto,
  ): Promise<User> {
    const context = `${QrPaymentService.name}.${this.verify.name}`;

    // 1. Hash token and lookup
    const hashedToken = createHash('sha256').update(token).digest('hex');

    const userSlug = await this.sharedRedisService.get(
      `qr:token:${hashedToken}`,
    );
    if (!userSlug) {
      this.logger.warn(`QR token invalid or expired`, context);
      throw new QrPaymentException(QrPaymentValidation.QR_TOKEN_INVALID);
    }

    // 2. Atomic delete (one-time use)
    const deleted = await this.sharedRedisService.del(
      `qr:token:${hashedToken}`,
    );
    if (deleted === 0) {
      this.logger.warn(`QR token already used`, context);
      throw new QrPaymentException(QrPaymentValidation.QR_TOKEN_ALREADY_USED);
    }

    // 3. Idempotency check (defensive — DEL above already guards races)
    const idempotentKey = `qr:idempotent:${order.slug}:${hashedToken}`;
    const existing = await this.sharedRedisService.get(idempotentKey);
    if (existing) {
      this.logger.warn(
        `Duplicate QR payment attempt for order ${order.slug}`,
        context,
      );
      throw new QrPaymentException(QrPaymentValidation.QR_TOKEN_ALREADY_USED);
    }

    // 4. Resolve customer
    const customer = await this.userUtils.getUser({
      where: { slug: userSlug ?? IsNull() },
    });

    // 5. Validate QR owner matches order owner
    if (order.owner?.slug !== customer.slug) {
      this.logger.warn(
        `QR owner ${customer.slug} does not match order owner ${order.owner?.slug}`,
        context,
      );
      throw new QrPaymentException(QrPaymentValidation.QR_OWNER_MISMATCH);
    }

    // 6. Validate staff belongs to order branch
    const staff = await this.userUtils.getUser({
      where: { id: currentUser.userId ?? IsNull() },
      relations: ['branch'],
    });

    if (!staff.branch || !order.branch || staff.branch.id !== order.branch.id) {
      this.logger.warn(
        `Staff ${staff.slug} not in order branch ${order.branch?.slug}`,
        context,
      );
      throw new QrPaymentException(QrPaymentValidation.FORBIDDEN_BRANCH);
    }

    return customer;
  }

  /**
   * Internal helper called by PaymentService.initiate after PAYMENT_PAID is
   * emitted. Sets the QR idempotency key. Must NEVER touch balance — that is
   * JobService's responsibility via the PAYMENT_PAID listener. Customer
   * notification is handled by NotificationUtils.sendNotificationAfterOrderIsPaid.
   */
  async finalize(token: string, order: Order, customer: User): Promise<void> {
    const context = `${QrPaymentService.name}.${this.finalize.name}`;

    const hashedToken = createHash('sha256').update(token).digest('hex');

    const qrIdempotentTtl = this.configService.get<number>('QR_IDEMPOTENT_TTL');

    // Set idempotency key
    await this.sharedRedisService.set(
      `qr:idempotent:${order.slug}:${hashedToken}`,
      '1',
      Number(qrIdempotentTtl),
    );

    this.logger.log(
      `QR payment finalized: order=${order.slug}, amount=${order.subtotal}, customer=${customer.slug}`,
      context,
    );
  }

  /**
   * Internal helper called by PaymentService.initiate for POINT payment when
   * the order cannot be paid directly by the owner's balance.
   * Creates a pending POINT payment (holding the QR image, like bank transfer)
   * and a static point payment QR with status INITIATE. QR data contains the
   * QR code, order, branch and amount (see point-payment-qr.payload.ts).
   *
   * @returns the pending payment
   */
  async createPointPaymentQr(order: Order): Promise<Payment> {
    const context = `${QrPaymentService.name}.${this.createPointPaymentQr.name}`;

    const code = randomBytes(32).toString('hex');

    // Branch is part of QR data, so it must be known before creating the QR
    if (!order.branch?.slug) {
      this.logger.warn(`Branch of order ${order.slug} not found`, context);
      throw new BranchException(BranchValidation.BRANCH_NOT_FOUND);
    }

    try {
      const qrData = buildPointPaymentQrPayload({
        code,
        amount: order.subtotal,
        orderSlug: order.slug,
        branchSlug: order.branch.slug,
      });
      const qrImage = await this.qrCodeService.generateQRCode(qrData);

      const payment = await this.dataSource.transaction(async (manager) => {
        const payment = manager.create(Payment, {
          paymentMethod: PaymentMethod.POINT,
          amount: order.subtotal,
          loss: order.loss,
          message: 'hoa don thanh toan',
          // Payer is unknown until a customer scans the QR
          userId: order.owner?.id,
          transactionId: uuidv4(),
          qrCode: qrImage,
          statusCode: PaymentStatus.PENDING,
          statusMessage: PaymentStatus.PENDING,
        });
        const createdPayment = await manager.save(payment);

        const pointPaymentQr = manager.create(PointPaymentQr, {
          code,
          amount: order.subtotal,
          status: PointPaymentQrStatus.INITIATE,
          order: { id: order.id } as Order,
          payment: createdPayment,
        });
        await manager.save(pointPaymentQr);

        return createdPayment;
      });

      this.logger.log(
        `Point payment QR created: order=${order.slug}, payment=${payment.slug}, amount=${order.subtotal}`,
        context,
      );
      return payment;
    } catch (error) {
      this.logger.error(
        `Error when creating point payment QR for order ${order.slug}: ${error.message}`,
        error.stack,
        context,
      );
      throw new QrPaymentException(
        QrPaymentValidation.ERROR_WHEN_CREATE_POINT_PAYMENT_QR,
      );
    }
  }

  /**
   * Retrieve point payment QR information before paying (scan preview)
   */
  async getPointPaymentQr(qrData: string): Promise<PointPaymentQrResponseDto> {
    const context = `${QrPaymentService.name}.${this.getPointPaymentQr.name}`;
    const { pointPaymentQr } = await this.resolvePointPaymentQr(
      qrData,
      context,
    );
    return this.toPointPaymentQrResponse(pointPaymentQr);
  }

  /**
   * Parse scanned QR data, find its point payment QR and compare QR data
   * (order, branch, amount) with stored data, like banks do before paying.
   */
  private async resolvePointPaymentQr(
    qrData: string,
    context: string,
  ): Promise<{
    payload: PointPaymentQrPayload;
    pointPaymentQr: PointPaymentQr;
  }> {
    const payload = parsePointPaymentQrPayload(qrData);
    if (!payload) {
      this.logger.warn(`Invalid point payment QR data: ${qrData}`, context);
      throw new QrPaymentException(
        QrPaymentValidation.POINT_PAYMENT_QR_DATA_INVALID,
      );
    }

    const pointPaymentQr = await this.dataSource
      .getRepository(PointPaymentQr)
      .findOne({
        where: { code: payload.code },
        relations: { order: { branch: true } },
      });
    if (!pointPaymentQr) {
      this.logger.warn(`Point payment QR ${payload.code} not found`, context);
      throw new QrPaymentException(
        QrPaymentValidation.POINT_PAYMENT_QR_NOT_FOUND,
      );
    }

    if (
      payload.orderSlug !== pointPaymentQr.order?.slug ||
      payload.branchSlug !== pointPaymentQr.order?.branch?.slug ||
      payload.amount !== Number(pointPaymentQr.amount)
    ) {
      this.logger.warn(
        `Point payment QR ${pointPaymentQr.slug} data mismatch: ${JSON.stringify(payload)}`,
        context,
      );
      throw new QrPaymentException(
        QrPaymentValidation.POINT_PAYMENT_QR_DATA_MISMATCH,
      );
    }

    return { payload, pointPaymentQr };
  }

  /**
   * Customer scans a point payment QR and pays the order with their balance.
   * Only QR with status INITIATE can be paid. Order and QR rows are locked
   * (SELECT ... FOR UPDATE) so the same QR cannot be paid twice, and payer
   * balance is deducted by a conditional atomic UPDATE (points >= amount). Balance is deducted here, JobService
   * skips deduction for payments completed by point payment QR.
   */
  async payPointPaymentQr(
    qrData: string,
    currentUser: CurrentUserDto,
  ): Promise<PointPaymentQrResponseDto> {
    const context = `${QrPaymentService.name}.${this.payPointPaymentQr.name}`;

    const payer = await this.userUtils.getUser({
      where: { id: currentUser.userId ?? IsNull() },
    });
    checkActiveUser(payer);

    // Resolve QR outside the transaction (its order never changes), so rows
    // can be locked in a fixed order: order -> QR -> balance. Same order as
    // flows that lock the order then cancel its payment (delete order, ...).
    const { payload, pointPaymentQr: qrRef } = await this.resolvePointPaymentQr(
      qrData,
      context,
    );
    this.validatePointPaymentQrStatus(qrRef, context);

    const { pointPaymentQr, order, remainingPoints } =
      await this.dataSource.transaction(async (manager) => {
        // 1. Lock order row so its payment/status cannot change while paying
        const lockedOrder = qrRef.order
          ? await manager
              .createQueryBuilder(Order, 'lockedOrder')
              .setLock('pessimistic_write')
              .where('lockedOrder.id = :id', { id: qrRef.order.id })
              .getOne()
          : null;

        // 2. Lock QR row to serialize concurrent scans
        const lockedQr = await manager.findOne(PointPaymentQr, {
          where: { id: qrRef.id },
          lock: { mode: 'pessimistic_write' },
        });
        this.validatePointPaymentQrStatus(lockedQr, context);

        // Relations are read after locks are held to get latest data
        const pointPaymentQr = await manager.findOne(PointPaymentQr, {
          where: { id: lockedQr.id },
          relations: { order: { payment: true, branch: true }, payment: true },
        });
        const order = lockedOrder ? pointPaymentQr.order : null;
        const payment = pointPaymentQr.payment;

        if (
          !order ||
          !payment ||
          order.status !== OrderStatus.PENDING ||
          order.payment?.id !== payment.id ||
          payment.statusCode !== PaymentStatus.PENDING ||
          Number(order.subtotal) !== Number(pointPaymentQr.amount) ||
          // Amount customer confirmed from QR data
          Number(order.subtotal) !== payload.amount
        ) {
          this.logger.warn(
            `Order ${order?.slug} of point payment QR ${pointPaymentQr.slug} is no longer payable`,
            context,
          );
          throw new QrPaymentException(
            QrPaymentValidation.POINT_PAYMENT_QR_ORDER_INVALID,
          );
        }

        // 3. Deduct payer balance atomically, only when enough points
        const deducted = await manager
          .createQueryBuilder()
          .update(Balance)
          .set({ points: () => 'points_column - :amount' })
          .where('user_column = :userId', { userId: payer.id })
          .andWhere('points_column >= :amount')
          .setParameter('amount', Number(pointPaymentQr.amount))
          .execute();
        if (!deducted.affected) {
          this.logger.warn(
            `Payer ${payer.slug} does not have enough points for QR ${pointPaymentQr.slug}`,
            context,
          );
          throw new BalanceException(BalanceValidation.INSUFFICIENT_BALANCE);
        }
        const balance = await manager
          .createQueryBuilder(Balance, 'payerBalance')
          .setLock('pessimistic_write')
          .where('payerBalance.user_column = :userId', { userId: payer.id })
          .getOne();

        Object.assign(payment, {
          userId: payer.id,
          statusCode: PaymentStatus.COMPLETED,
          statusMessage: PaymentStatus.COMPLETED,
        } as Partial<Payment>);
        await manager.save(payment);

        Object.assign(pointPaymentQr, {
          status: PointPaymentQrStatus.COMPLETED,
          paidBy: payer,
          paidAt: new Date(),
        } as Partial<PointPaymentQr>);
        await manager.save(pointPaymentQr);

        return { pointPaymentQr, order, remainingPoints: balance.points };
      });

    // Point transaction history (balance already deducted in transaction)
    try {
      await this.sharedPointTransactionService.create({
        type: PointTransactionTypeEnum.OUT,
        desc: `Sử dụng ${CurrencyUtil.formatCurrency(pointPaymentQr.amount)} xu thanh toán đơn hàng`,
        objectType: PointTransactionObjectTypeEnum.ORDER,
        objectSlug: order.slug,
        points: pointPaymentQr.amount,
        userSlug: payer.slug,
        balance: remainingPoints,
      } as CreatePointTransactionDto);
    } catch (error) {
      this.logger.error(
        `Error when creating point transaction for order ${order.slug}: ${error.message}`,
        error.stack,
        context,
      );
    }

    // Update order status (balance already deducted above)
    this.eventEmitter.emit(PaymentAction.PAYMENT_PAID, { orderId: order.id });

    this.logger.log(
      `Point payment QR paid: order=${order.slug}, amount=${pointPaymentQr.amount}, payer=${payer.slug}`,
      context,
    );

    return this.toPointPaymentQrResponse(pointPaymentQr);
  }

  /**
   * Point payment QR info of a payment (status, who paid and when), so order
   * responses can show the payer of a point payment made through a QR.
   * Returns null when the payment was not made through a point payment QR.
   */
  async getPointPaymentQrInfo(
    paymentId: string,
  ): Promise<PointPaymentQrInfoResponseDto | null> {
    const pointPaymentQr = await this.dataSource
      .getRepository(PointPaymentQr)
      .findOne({
        where: { payment: { id: paymentId ?? IsNull() } },
        relations: { paidBy: true },
      });
    if (!pointPaymentQr) return null;

    const paidBy = pointPaymentQr.paidBy;
    return {
      status: pointPaymentQr.status,
      paidAt: pointPaymentQr.paidAt,
      paidBy: paidBy
        ? {
            slug: paidBy.slug,
            phonenumber: paidBy.phonenumber,
            firstName: paidBy.firstName,
            lastName: paidBy.lastName,
          }
        : undefined,
    };
  }

  /**
   * Throws when the payment has already been paid by its point payment QR.
   * Called before replacing an order payment, so no new payment is created.
   */
  async validatePaymentNotPaidByPointPaymentQr(payment?: Payment) {
    if (!payment || payment.paymentMethod !== PaymentMethod.POINT) return;

    const isPaid = await this.dataSource.getRepository(PointPaymentQr).exists({
      where: {
        payment: { id: payment.id },
        status: PointPaymentQrStatus.COMPLETED,
      },
    });
    if (isPaid) {
      throw new QrPaymentException(
        QrPaymentValidation.POINT_PAYMENT_QR_ALREADY_COMPLETED,
      );
    }
  }

  private validatePointPaymentQrStatus(
    pointPaymentQr: PointPaymentQr,
    context: string,
  ) {
    switch (pointPaymentQr.status) {
      case PointPaymentQrStatus.INITIATE:
        return;
      case PointPaymentQrStatus.COMPLETED:
        this.logger.warn(
          `Point payment QR ${pointPaymentQr.slug} already completed`,
          context,
        );
        throw new QrPaymentException(
          QrPaymentValidation.POINT_PAYMENT_QR_ALREADY_COMPLETED,
        );
      default:
        this.logger.warn(
          `Point payment QR ${pointPaymentQr.slug} is ${pointPaymentQr.status}`,
          context,
        );
        throw new QrPaymentException(
          QrPaymentValidation.POINT_PAYMENT_QR_CANCELLED,
        );
    }
  }

  private toPointPaymentQrResponse(
    pointPaymentQr: PointPaymentQr,
  ): PointPaymentQrResponseDto {
    return {
      slug: pointPaymentQr.slug,
      code: pointPaymentQr.code,
      amount: pointPaymentQr.amount,
      status: pointPaymentQr.status,
      orderSlug: pointPaymentQr.order?.slug,
      branchName: pointPaymentQr.order?.branch?.name,
      paidAt: pointPaymentQr.paidAt,
      createdAt: pointPaymentQr.createdAt,
    };
  }
}
