import { RoleEnum } from 'src/role/role.enum';

export const PaymentMethod = {
  BANK_TRANSFER: 'bank-transfer',
  CASH: 'cash',
  // INTERNAL: 'internal',
  POINT: 'point',
  CREDIT_CARD: 'credit-card',
};

// Payment methods a role must not use. Waiters do not handle money at the
// counter, so they cannot take cash or swipe a card
export const FORBIDDEN_PAYMENT_METHODS_BY_ROLE: Record<string, string[]> = {
  [RoleEnum.Waiter]: [PaymentMethod.CASH, PaymentMethod.CREDIT_CARD],
};

export const PaymentStatus = {
  PENDING: 'pending',
  COMPLETED: 'completed',
  FAILED: 'failed',
  CANCELLED: 'cancelled',
};

// Option when paying by point (xu)
export const PointPaymentType = {
  // Pay with order owner's balance
  SELF: 'self',
  // Generate a QR for any customer to scan and pay with their balance
  QR: 'qr',
};

export const PaymentAction = {
  PAYMENT_PAID: 'payment.paid',
  CARD_ORDER_PAYMENT_PAID: 'card-order-payment.paid',
};

export const ModeCancelQRBankTransfer = {
  APPLY: 'apply',
  NOT_APPLY: 'not-apply',
};

export const PaymentMethodMapper = {
  [PaymentMethod.BANK_TRANSFER]: 'Chuyển khoản ngân hàng',
  [PaymentMethod.CASH]: 'Tiền mặt',
  [PaymentMethod.POINT]: 'Thanh toán bằng xu',
  [PaymentMethod.CREDIT_CARD]: 'Thẻ tín dụng'
}
