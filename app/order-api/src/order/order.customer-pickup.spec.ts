import { In } from 'typeorm';
import { OrderService } from './order.service';
import { OrderStatus } from './order.constants';
import { OrderException } from './order.exception';
import { OrderValidation } from './order.validation';
import { Order } from './order.entity';
import { RoleEnum } from 'src/role/role.enum';
import { NotificationException } from 'src/notification/notification.exception';
import { NotificationValidation } from 'src/notification/notification.validation';

// order.service.spec.ts dung Test.createTestingModule voi toan bo provider
// that, va dang hong san vi thieu PrinterProducer. Hai ham o day chi dung vai
// dependency nen gan thang vao instance, khong phu thuoc thu tu constructor.
describe('OrderService - call customer to get order', () => {
  const staffId = 'staff-id';
  const slug = 'order-slug';

  // Chi quan he mot-mot va chi cac cot can dung: them mot tap hop (orderItems,
  // voucher.voucherProducts, ...) vao day la quay lai cau SELECT nhan dong da
  // lam client timeout.
  const expectedFindOne = {
    where: { slug },
    relations: { owner: { role: true }, table: true, branch: true },
    select: {
      id: true,
      slug: true,
      status: true,
      type: true,
      referenceNumber: true,
      createdAt: true,
      owner: {
        id: true,
        phonenumber: true,
        role: { id: true, name: true },
      },
      table: { id: true, slug: true, name: true },
      branch: { id: true, slug: true, name: true },
    },
  };

  let service: OrderService;
  let orderRepository: { findOne: jest.Mock; update: jest.Mock };
  let notificationUtils: { sendNotificationForCustomerToGetOrder: jest.Mock };
  let orderUtils: { getOrder: jest.Mock };
  let getOrderBySlug: jest.SpyInstance;

  const buildOrder = (
    status: OrderStatus,
    owner: Partial<Order['owner']> | null = {
      id: 'customer-id',
      phonenumber: '0901234567',
      role: { name: RoleEnum.Customer } as Order['owner']['role'],
    },
  ) =>
    ({
      id: 'order-id',
      slug,
      status,
      owner,
    }) as Order;

  const expectErrorCode = async (promise: Promise<unknown>, code: number) => {
    const error = await promise.catch((e) => e);
    expect(error).toBeInstanceOf(OrderException);
    expect((error as OrderException).errorCodeValue.code).toBe(code);
  };

  beforeEach(() => {
    orderRepository = {
      findOne: jest.fn(),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
    };
    notificationUtils = {
      sendNotificationForCustomerToGetOrder: jest
        .fn()
        .mockResolvedValue(undefined),
    };

    orderUtils = { getOrder: jest.fn() };

    service = Object.create(OrderService.prototype);
    Object.assign(service, {
      orderRepository,
      notificationUtils,
      orderUtils,
      logger: { log: jest.fn(), warn: jest.fn(), error: jest.fn() },
    });
    getOrderBySlug = jest.spyOn(service, 'getOrderBySlug');
  });

  // Ca hai duong nang deu khong duoc dung toi o day.
  afterEach(() => {
    expect(orderUtils.getOrder).not.toHaveBeenCalled();
    expect(getOrderBySlug).not.toHaveBeenCalled();
  });

  describe('callCustomerToGetOrder', () => {
    it('loads only one-to-one relations and notifies the customer', async () => {
      const order = buildOrder(OrderStatus.PAID);
      orderRepository.findOne.mockResolvedValue(order);

      await service.callCustomerToGetOrder(staffId, slug);

      expect(orderRepository.findOne).toHaveBeenCalledWith(expectedFindOne);
      expect(
        notificationUtils.sendNotificationForCustomerToGetOrder,
      ).toHaveBeenCalledWith(staffId, order);
    });

    it('throws ORDER_NOT_FOUND without notifying', async () => {
      orderRepository.findOne.mockResolvedValue(null);

      await expectErrorCode(
        service.callCustomerToGetOrder(staffId, slug),
        OrderValidation.ORDER_NOT_FOUND.code,
      );
      expect(
        notificationUtils.sendNotificationForCustomerToGetOrder,
      ).not.toHaveBeenCalled();
    });
  });

  describe('completeOrder', () => {
    it.each([OrderStatus.PAID, OrderStatus.SHIPPING])(
      'completes a %s order and calls the customer to get it',
      async (status) => {
        const order = buildOrder(status);
        orderRepository.findOne.mockResolvedValue(order);

        await service.completeOrder(staffId, slug);

        expect(orderRepository.findOne).toHaveBeenCalledWith(expectedFindOne);
        expect(orderRepository.update).toHaveBeenCalledWith(
          {
            id: order.id,
            status: In([OrderStatus.PAID, OrderStatus.SHIPPING]),
          },
          { status: OrderStatus.COMPLETED },
        );
        expect(
          notificationUtils.sendNotificationForCustomerToGetOrder,
        ).toHaveBeenCalledWith(staffId, order);
        expect(
          notificationUtils.sendNotificationForCustomerToGetOrder.mock
            .calls[0][1].status,
        ).toBe(OrderStatus.COMPLETED);
      },
    );

    it.each([OrderStatus.PENDING, OrderStatus.CANCEL, OrderStatus.COMPLETED])(
      'rejects a %s order without touching it or notifying',
      async (status) => {
        orderRepository.findOne.mockResolvedValue(buildOrder(status));

        await expectErrorCode(
          service.completeOrder(staffId, slug),
          OrderValidation.ORDER_CAN_NOT_BE_COMPLETED.code,
        );
        expect(orderRepository.update).not.toHaveBeenCalled();
        expect(
          notificationUtils.sendNotificationForCustomerToGetOrder,
        ).not.toHaveBeenCalled();
      },
    );

    it('throws ORDER_NOT_FOUND when the order does not exist', async () => {
      orderRepository.findOne.mockResolvedValue(null);

      await expectErrorCode(
        service.completeOrder(staffId, slug),
        OrderValidation.ORDER_NOT_FOUND.code,
      );
      expect(orderRepository.update).not.toHaveBeenCalled();
    });

    it('rejects when the status changed between read and update', async () => {
      orderRepository.findOne.mockResolvedValue(buildOrder(OrderStatus.PAID));
      orderRepository.update.mockResolvedValue({ affected: 0 });

      await expectErrorCode(
        service.completeOrder(staffId, slug),
        OrderValidation.ORDER_CAN_NOT_BE_COMPLETED.code,
      );
      expect(
        notificationUtils.sendNotificationForCustomerToGetOrder,
      ).not.toHaveBeenCalled();
    });

    it('does not notify when the update itself fails', async () => {
      orderRepository.findOne.mockResolvedValue(buildOrder(OrderStatus.PAID));
      orderRepository.update.mockRejectedValue(new Error('read ECONNRESET'));

      await expect(service.completeOrder(staffId, slug)).rejects.toThrow(
        'read ECONNRESET',
      );
      expect(
        notificationUtils.sendNotificationForCustomerToGetOrder,
      ).not.toHaveBeenCalled();
    });

    it.each([
      [
        'walk-in default customer',
        {
          id: 'default-id',
          phonenumber: 'default-customer',
          role: { name: RoleEnum.Customer },
        },
      ],
      ['staff-owned order', { id: 'staff', role: { name: RoleEnum.Staff } }],
      ['order without owner', null],
    ])('completes but skips notification for %s', async (_label, owner) => {
      orderRepository.findOne.mockResolvedValue(
        buildOrder(OrderStatus.PAID, owner as Partial<Order['owner']> | null),
      );

      await expect(
        service.completeOrder(staffId, slug),
      ).resolves.toBeUndefined();

      expect(orderRepository.update).toHaveBeenCalled();
      expect(
        notificationUtils.sendNotificationForCustomerToGetOrder,
      ).not.toHaveBeenCalled();
    });

    it('still completes when sending the notification fails', async () => {
      orderRepository.findOne.mockResolvedValue(
        buildOrder(OrderStatus.SHIPPING),
      );
      notificationUtils.sendNotificationForCustomerToGetOrder.mockRejectedValue(
        new NotificationException(NotificationValidation.SENDER_NOT_FOUND),
      );

      await expect(
        service.completeOrder(staffId, slug),
      ).resolves.toBeUndefined();
      expect(orderRepository.update).toHaveBeenCalled();
    });
  });
});
