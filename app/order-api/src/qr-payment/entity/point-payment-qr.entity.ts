import { AutoMap } from '@automapper/classes';
import { Base } from 'src/app/base.entity';
import { Order } from 'src/order/order.entity';
import { Payment } from 'src/payment/entity/payment.entity';
import { User } from 'src/user/user.entity';
import { Column, Entity, JoinColumn, ManyToOne, OneToOne } from 'typeorm';
import { PointPaymentQrStatus } from '../qr-payment.constants';

/**
 * Static QR generated for an order paid by point (xu).
 * Any customer can scan it and pay the order with their own balance.
 */
@Entity('point_payment_qr_tbl')
export class PointPaymentQr extends Base {
  @AutoMap()
  @Column({ name: 'code_column', unique: true })
  code: string;

  @AutoMap()
  @Column({ name: 'amount_column' })
  amount: number;

  @AutoMap()
  @Column({
    name: 'status_column',
    default: PointPaymentQrStatus.INITIATE,
  })
  status: string;

  @ManyToOne(() => Order)
  @JoinColumn({ name: 'order_column' })
  order: Order;

  @OneToOne(() => Payment)
  @JoinColumn({ name: 'payment_column' })
  payment: Payment;

  // Customer who scanned the QR and paid the order
  @ManyToOne(() => User, { nullable: true })
  @JoinColumn({ name: 'paid_by_column' })
  paidBy?: User;

  @AutoMap()
  @Column({ name: 'paid_at_column', type: 'timestamp', nullable: true })
  paidAt?: Date;
}
