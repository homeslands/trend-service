import { createErrorCode, TErrorCodeValue } from 'src/app/app.validation';

export const QR_TOKEN_INVALID = 'QR_TOKEN_INVALID';
export const QR_TOKEN_ALREADY_USED = 'QR_TOKEN_ALREADY_USED';
export const INSUFFICIENT_BALANCE = 'INSUFFICIENT_BALANCE';
export const FORBIDDEN_BRANCH = 'FORBIDDEN_BRANCH';
export const QR_OWNER_MISMATCH = 'QR_OWNER_MISMATCH';
export const POINT_PAYMENT_QR_NOT_FOUND = 'POINT_PAYMENT_QR_NOT_FOUND';
export const POINT_PAYMENT_QR_ALREADY_COMPLETED =
  'POINT_PAYMENT_QR_ALREADY_COMPLETED';
export const POINT_PAYMENT_QR_CANCELLED = 'POINT_PAYMENT_QR_CANCELLED';
export const POINT_PAYMENT_QR_ORDER_INVALID = 'POINT_PAYMENT_QR_ORDER_INVALID';
export const POINT_PAYMENT_QR_DATA_REQUIRED = 'POINT_PAYMENT_QR_DATA_REQUIRED';
export const ERROR_WHEN_CREATE_POINT_PAYMENT_QR =
  'ERROR_WHEN_CREATE_POINT_PAYMENT_QR';
export const POINT_PAYMENT_QR_DATA_INVALID = 'POINT_PAYMENT_QR_DATA_INVALID';
export const POINT_PAYMENT_QR_DATA_MISMATCH = 'POINT_PAYMENT_QR_DATA_MISMATCH';

export type TQrPaymentErrorCodeKey =
  | typeof QR_TOKEN_INVALID
  | typeof QR_TOKEN_ALREADY_USED
  | typeof INSUFFICIENT_BALANCE
  | typeof FORBIDDEN_BRANCH
  | typeof QR_OWNER_MISMATCH
  | typeof POINT_PAYMENT_QR_NOT_FOUND
  | typeof POINT_PAYMENT_QR_ALREADY_COMPLETED
  | typeof POINT_PAYMENT_QR_CANCELLED
  | typeof POINT_PAYMENT_QR_ORDER_INVALID
  | typeof POINT_PAYMENT_QR_DATA_REQUIRED
  | typeof ERROR_WHEN_CREATE_POINT_PAYMENT_QR
  | typeof POINT_PAYMENT_QR_DATA_INVALID
  | typeof POINT_PAYMENT_QR_DATA_MISMATCH;

export type TQrPaymentErrorCode = Record<
  TQrPaymentErrorCodeKey,
  TErrorCodeValue
>;

// 160201 - 160300
export const QrPaymentValidation: TQrPaymentErrorCode = {
  QR_TOKEN_INVALID: createErrorCode(
    160201,
    'QR token is invalid or has expired',
  ),
  QR_TOKEN_ALREADY_USED: createErrorCode(
    160202,
    'QR token has already been used',
  ),
  INSUFFICIENT_BALANCE: createErrorCode(
    160203,
    'Customer does not have enough points',
  ),
  FORBIDDEN_BRANCH: createErrorCode(
    160204,
    'Staff does not belong to the order branch',
  ),
  QR_OWNER_MISMATCH: createErrorCode(
    160205,
    'QR token does not belong to the order owner',
  ),
  POINT_PAYMENT_QR_NOT_FOUND: createErrorCode(
    160206,
    'Point payment QR not found',
  ),
  POINT_PAYMENT_QR_ALREADY_COMPLETED: createErrorCode(
    160207,
    'Point payment QR has already been paid',
  ),
  POINT_PAYMENT_QR_CANCELLED: createErrorCode(
    160208,
    'Point payment QR has been cancelled',
  ),
  POINT_PAYMENT_QR_ORDER_INVALID: createErrorCode(
    160209,
    'Order of point payment QR is no longer payable',
  ),
  POINT_PAYMENT_QR_DATA_REQUIRED: createErrorCode(
    160210,
    'Point payment QR data is required',
  ),
  ERROR_WHEN_CREATE_POINT_PAYMENT_QR: createErrorCode(
    160211,
    'Error when creating point payment QR',
  ),
  POINT_PAYMENT_QR_DATA_INVALID: createErrorCode(
    160212,
    'Point payment QR data is invalid',
  ),
  POINT_PAYMENT_QR_DATA_MISMATCH: createErrorCode(
    160213,
    'Point payment QR data does not match the order',
  ),
};
