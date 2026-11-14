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
// that, va dang hong san vi thieu PrinterProducer. completeOrder chi dung 5
// dependency nen gan thang vao instance, khong phu thuoc thu tu constructor.
describe('OrderService.completeOrder', () => {
  const staffId = 'staff-id';
  const slug = 'order-slug';

  let service: OrderService;
  let orderRepository: { update: jest.Mock };
  let orderUtils: { getOrder: jest.Mock };
  let notificationUtils: { sendNotificationForCustomerToGetOrder: jest.Mock };
  let mapper: { map: jest.Mock };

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
    orderRepository = { update: jest.fn().mockResolvedValue({ affected: 1 }) };
    orderUtils = { getOrder: jest.fn() };
    notificationUtils = {
      sendNotificationForCustomerToGetOrder: jest
        .fn()
        .mockResolvedValue(undefined),
    };
    mapper = { map: jest.fn((order: Order) => ({ ...order })) };

    service = Object.create(OrderService.prototype);
    Object.assign(service, {
      orderRepository,
      orderUtils,
      notificationUtils,
      mapper,
      logger: { log: jest.fn(), warn: jest.fn(), error: jest.fn() },
    });
  });

  it.each([OrderStatus.PAID, OrderStatus.SHIPPING])(
    'completes a %s order and calls the customer to get it',
    async (status) => {
      const order = buildOrder(status);
      orderUtils.getOrder.mockResolvedValue(order);

      const result = await service.completeOrder(staffId, slug);

      expect(orderUtils.getOrder).toHaveBeenCalledWith({ where: { slug } });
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
        notificationUtils.sendNotificationForCustomerToGetOrder.mock.calls[0][1]
          .status,
      ).toBe(OrderStatus.COMPLETED);
      expect(result.status).toBe(OrderStatus.COMPLETED);
    },
  );

  it.each([OrderStatus.PENDING, OrderStatus.CANCEL, OrderStatus.COMPLETED])(
    'rejects a %s order without touching it or notifying',
    async (status) => {
      orderUtils.getOrder.mockResolvedValue(buildOrder(status));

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

  it('propagates ORDER_NOT_FOUND from getOrder', async () => {
    orderUtils.getOrder.mockRejectedValue(
      new OrderException(OrderValidation.ORDER_NOT_FOUND),
    );

    await expectErrorCode(
      service.completeOrder(staffId, slug),
      OrderValidation.ORDER_NOT_FOUND.code,
    );
    expect(orderRepository.update).not.toHaveBeenCalled();
  });

  it('rejects when the status changed between read and update', async () => {
    orderUtils.getOrder.mockResolvedValue(buildOrder(OrderStatus.PAID));
    orderRepository.update.mockResolvedValue({ affected: 0 });

    await expectErrorCode(
      service.completeOrder(staffId, slug),
      OrderValidation.ORDER_CAN_NOT_BE_COMPLETED.code,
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
    orderUtils.getOrder.mockResolvedValue(
      buildOrder(OrderStatus.PAID, owner as Partial<Order['owner']> | null),
    );

    const result = await service.completeOrder(staffId, slug);

    expect(result.status).toBe(OrderStatus.COMPLETED);
    expect(orderRepository.update).toHaveBeenCalled();
    expect(
      notificationUtils.sendNotificationForCustomerToGetOrder,
    ).not.toHaveBeenCalled();
  });

  it('still completes when sending the notification fails', async () => {
    orderUtils.getOrder.mockResolvedValue(buildOrder(OrderStatus.SHIPPING));
    notificationUtils.sendNotificationForCustomerToGetOrder.mockRejectedValue(
      new NotificationException(NotificationValidation.SENDER_NOT_FOUND),
    );

    const result = await service.completeOrder(staffId, slug);

    expect(result.status).toBe(OrderStatus.COMPLETED);
  });
});
