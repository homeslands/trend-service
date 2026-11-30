import { RoleEnum } from 'src/role/role.enum';
import { PaymentMethod } from './payment.constants';
import { isPaymentMethodAllowedForRole } from './payment.utils';

describe('isPaymentMethodAllowedForRole', () => {
  it.each([PaymentMethod.CASH, PaymentMethod.CREDIT_CARD])(
    'blocks waiter from paying with %s',
    (method) => {
      expect(isPaymentMethodAllowedForRole(RoleEnum.Waiter, method)).toBe(
        false,
      );
    },
  );

  it.each([PaymentMethod.BANK_TRANSFER, PaymentMethod.POINT])(
    'lets waiter pay with %s',
    (method) => {
      expect(isPaymentMethodAllowedForRole(RoleEnum.Waiter, method)).toBe(
        true,
      );
    },
  );

  it.each([
    RoleEnum.Staff,
    RoleEnum.Manager,
    RoleEnum.Admin,
    RoleEnum.SuperAdmin,
  ])('keeps every payment method for %s', (role) => {
    for (const method of Object.values(PaymentMethod)) {
      expect(isPaymentMethodAllowedForRole(role, method)).toBe(true);
    }
  });

  it('does not block when the role is unknown', () => {
    expect(isPaymentMethodAllowedForRole(undefined, PaymentMethod.CASH)).toBe(
      true,
    );
  });
});
