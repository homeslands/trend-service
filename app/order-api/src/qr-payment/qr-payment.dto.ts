import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString } from 'class-validator';
import { PointPaymentQrStatus } from './qr-payment.constants';
import { POINT_PAYMENT_QR_DATA_REQUIRED } from './qr-payment.validation';

export class GenerateQrPaymentResponseDto {
  @ApiProperty({ description: 'Raw token (64 hex chars)' })
  token: string;

  @ApiProperty({ description: 'Token expiration time' })
  expiresAt: string;
}

export class PointPaymentQrDataRequestDto {
  @ApiProperty({ description: 'Raw data scanned from point payment QR' })
  @IsNotEmpty({ message: POINT_PAYMENT_QR_DATA_REQUIRED })
  @IsString()
  qrData: string;
}

export class PointPaymentQrPayerResponseDto {
  @ApiProperty()
  slug: string;

  @ApiProperty()
  phonenumber: string;

  @ApiProperty({ required: false })
  firstName?: string;

  @ApiProperty({ required: false })
  lastName?: string;
}

/**
 * Point payment QR info attached to a payment of an order,
 * so clients know who scanned the QR and paid the order.
 */
export class PointPaymentQrInfoResponseDto {
  @ApiProperty({ enum: PointPaymentQrStatus })
  status: string;

  @ApiProperty({ required: false })
  paidAt?: Date;

  @ApiProperty({ required: false, type: PointPaymentQrPayerResponseDto })
  paidBy?: PointPaymentQrPayerResponseDto;
}

export class PointPaymentQrResponseDto {
  @ApiProperty()
  slug: string;

  @ApiProperty()
  code: string;

  @ApiProperty()
  amount: number;

  @ApiProperty({ enum: PointPaymentQrStatus })
  status: string;

  @ApiProperty()
  orderSlug: string;

  @ApiProperty({ required: false })
  branchName?: string;

  @ApiProperty({ required: false })
  paidAt?: Date;

  @ApiProperty()
  createdAt: Date;
}
