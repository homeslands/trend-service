/**
 * Point payment QR payload, built like bank QR (EMVCo MPM / VietQR):
 * a list of TLV fields (2-digit tag, 2-digit length, value) ended by a
 * CRC16-CCITT checksum (tag 63). Scanned payload is parsed and compared
 * with data stored in DB before paying.
 *
 * 00 Payload format indicator  "01"
 * 01 Point of initiation       "12" (dynamic, one QR per payment)
 * 38 Merchant account template
 *    00 GUID                   POINT_PAYMENT_QR_GUID
 *    01 QR code                point payment QR code
 * 54 Amount                    points to pay
 * 58 Country code              "VN"
 * 62 Additional data template
 *    01 Bill number            order slug
 *    07 Terminal label         branch slug
 * 63 CRC                       CRC16-CCITT of the payload up to "6304"
 */
export const POINT_PAYMENT_QR_GUID = 'ORDER.POINT';

const PointPaymentQrTag = {
  PAYLOAD_FORMAT: '00',
  POINT_OF_INITIATION: '01',
  MERCHANT_ACCOUNT: '38',
  AMOUNT: '54',
  COUNTRY_CODE: '58',
  ADDITIONAL_DATA: '62',
  CRC: '63',
};

const MerchantAccountTag = {
  GUID: '00',
  CODE: '01',
};

const AdditionalDataTag = {
  BILL_NUMBER: '01',
  TERMINAL_LABEL: '07',
};

const PAYLOAD_FORMAT = '01';
const POINT_OF_INITIATION_DYNAMIC = '12';
const COUNTRY_CODE = 'VN';

export interface PointPaymentQrPayload {
  code: string;
  amount: number;
  orderSlug: string;
  branchSlug: string;
}

function tlv(tag: string, value: string): string {
  if (value.length > 99) {
    throw new Error(`Value of tag ${tag} is too long`);
  }
  return `${tag}${value.length.toString().padStart(2, '0')}${value}`;
}

/**
 * Parse TLV fields. Returns null when the data is malformed.
 */
function parseTlv(data: string): Map<string, string> | null {
  const fields = new Map<string, string>();
  let index = 0;
  while (index < data.length) {
    const tag = data.substring(index, index + 2);
    const length = Number(data.substring(index + 2, index + 4));
    const value = data.substring(index + 4, index + 4 + length);
    if (
      !/^\d{2}$/.test(tag) ||
      !/^\d{2}$/.test(data.substring(index + 2, index + 4)) ||
      value.length !== length ||
      fields.has(tag)
    ) {
      return null;
    }
    fields.set(tag, value);
    index += 4 + length;
  }
  return fields;
}

// CRC16-CCITT (poly 0x1021, init 0xFFFF), same as EMVCo QR
function crc16(data: string): string {
  let crc = 0xffff;
  for (const byte of Buffer.from(data, 'utf8')) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) {
      crc = crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1;
      crc &= 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export function buildPointPaymentQrPayload(
  payload: PointPaymentQrPayload,
): string {
  const data =
    tlv(PointPaymentQrTag.PAYLOAD_FORMAT, PAYLOAD_FORMAT) +
    tlv(PointPaymentQrTag.POINT_OF_INITIATION, POINT_OF_INITIATION_DYNAMIC) +
    tlv(
      PointPaymentQrTag.MERCHANT_ACCOUNT,
      tlv(MerchantAccountTag.GUID, POINT_PAYMENT_QR_GUID) +
        tlv(MerchantAccountTag.CODE, payload.code),
    ) +
    tlv(PointPaymentQrTag.AMOUNT, String(payload.amount)) +
    tlv(PointPaymentQrTag.COUNTRY_CODE, COUNTRY_CODE) +
    tlv(
      PointPaymentQrTag.ADDITIONAL_DATA,
      tlv(AdditionalDataTag.BILL_NUMBER, payload.orderSlug) +
        tlv(AdditionalDataTag.TERMINAL_LABEL, payload.branchSlug),
    ) +
    `${PointPaymentQrTag.CRC}04`;
  return data + crc16(data);
}

/**
 * Parse scanned point payment QR data.
 * Returns null when the data is not a valid point payment QR
 * (malformed, wrong checksum, not issued by this system, missing fields).
 */
export function parsePointPaymentQrPayload(
  qrData: string,
): PointPaymentQrPayload | null {
  if (typeof qrData !== 'string' || qrData.length < 8) return null;

  // Checksum covers everything before the 4 CRC characters
  const content = qrData.substring(0, qrData.length - 4);
  const checksum = qrData.substring(qrData.length - 4).toUpperCase();
  if (!content.endsWith(`${PointPaymentQrTag.CRC}04`)) return null;
  if (crc16(content) !== checksum) return null;

  const fields = parseTlv(qrData);
  if (!fields) return null;
  if (
    fields.get(PointPaymentQrTag.PAYLOAD_FORMAT) !== PAYLOAD_FORMAT ||
    fields.get(PointPaymentQrTag.COUNTRY_CODE) !== COUNTRY_CODE
  ) {
    return null;
  }

  const merchantAccount = parseTlv(
    fields.get(PointPaymentQrTag.MERCHANT_ACCOUNT) ?? '',
  );
  const additionalData = parseTlv(
    fields.get(PointPaymentQrTag.ADDITIONAL_DATA) ?? '',
  );
  if (
    !merchantAccount ||
    !additionalData ||
    merchantAccount.get(MerchantAccountTag.GUID) !== POINT_PAYMENT_QR_GUID
  ) {
    return null;
  }

  const code = merchantAccount.get(MerchantAccountTag.CODE);
  const amountText = fields.get(PointPaymentQrTag.AMOUNT);
  const orderSlug = additionalData.get(AdditionalDataTag.BILL_NUMBER);
  const branchSlug = additionalData.get(AdditionalDataTag.TERMINAL_LABEL);
  if (!code || !orderSlug || !branchSlug || !/^\d+$/.test(amountText ?? '')) {
    return null;
  }

  return { code, amount: Number(amountText), orderSlug, branchSlug };
}
