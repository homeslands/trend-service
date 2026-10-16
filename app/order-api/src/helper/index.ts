import moment from 'moment';
import { PaymentMethod } from 'src/payment/payment.constants';
import { v4 as uuidv4 } from 'uuid';

/**
 *  Format moment to yyyy-MM-ddTHH:mm:ss.SSSZ format
 * @returns {string} formatted moment
 */
export const formatMoment = (): string =>
  moment()
    .format('YYYY-MM-DDTHH:mm:ss.SSSZ')
    .replace(/(\+\d{2}):(\d{2})$/, '$1$2');

/**
 * Format number to currency
 * @param {number} number
 * @returns {string} formatted currency
 */
export function formatCurrency(number: number): string {
  return `${number.toString().replace(/(\d)(?=(\d{3})+(?!\d))/g, '$1.')}`;
}

/**
 * Get the day index (0 = Monday, 1 = Tuesday, etc.)
 * @param {Date} date
 * @returns {number} day index
 */
export const getDayIndex = (date: Date): number => {
  const startOfWeek = moment(date).startOf('isoWeek'); // Monday of the week for the target date
  return moment(date).diff(startOfWeek, 'days'); // Get the day index (0 = Monday, 1 = Tuesday, etc.)
};

export const formatDate = (date: Date, format: string) => {
  return moment(date).format(format);
};

export const formatPaymentMethod = (method: string) => {
  switch (method) {
    case PaymentMethod.BANK_TRANSFER:
      return 'Chuyển khoản';
    case PaymentMethod.CASH:
      return 'Tiền mặt';
    // case PaymentMethod.INTERNAL:
    //   return 'Ví nội bộ';
    case PaymentMethod.POINT:
      return 'Xu';
    case PaymentMethod.CREDIT_CARD:
      return 'Thẻ ngân hàng';
    default:
      return 'Không tìm thấy PTTT';
  }
};

/**
 * Return 13 characters from random UUID
 */
export const getRandomString = () => {
  const uuid = uuidv4(); // Generate a UUID
  const numericPart = uuid.replace(/-/g, ''); // Remove non-numeric characters
  return numericPart.slice(0, 10); // Get the first 13 digits
};

/**
 * Get a unique phone number
 * @returns {string} unique phone number
 */
let counter = 0;

export const getUniquePhoneNumber = (): string => {
  counter = (counter + 1) % 1000;

  const timestamp = Date.now().toString().slice(-6);
  const count = counter.toString().padStart(3, '0');

  return `0${timestamp}${count}`;
};

/**
 * Gan san mot handler rejection cho tung promise trong mang.
 *
 * `.map(async ...)` khoi chay cac promise NGAY LAP TUC, nhung `Promise.all`
 * tuong ung thuong chi duoc await rat lau sau do - trong code nay co cho cach
 * nhau 84-89 dong, di qua ca `createQueryRunner()` va `startTransaction()`.
 * Promise nao reject trong khoang trong do khong co ai nhan, thanh unhandled
 * rejection, va Node ket thuc process voi exit 1. Day la nguyen nhan 5/5
 * container order-api chet tren cloud ngay 12/10/2026: mot `findOne` tra
 * `read ECONNRESET` khi pool con socket da bi IPVS xoa state.
 *
 * Gan `.catch` vao tung promise la du de khong con promise mo coi. `Promise.all`
 * phia sau VAN reject y nhu cu, nen luong xu ly loi hien co khong thay doi -
 * chi khac la loi di vao try/catch thay vi ha ca process.
 */
export function guardOrphanRejections<T>(promises: Promise<T>[]): Promise<T>[] {
  promises.forEach((promise) => {
    void promise.catch(() => undefined);
  });
  return promises;
}
