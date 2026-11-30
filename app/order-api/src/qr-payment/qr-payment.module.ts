import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from 'src/user/user.entity';
import { SharedModule } from 'src/shared/shared.module';
import { QrPaymentController } from './qr-payment.controller';
import { QrPaymentService } from './qr-payment.service';
import { UserUtils } from 'src/user/user.utils';
import { PointPaymentQr } from './entity/point-payment-qr.entity';
import { QrCodeModule } from 'src/qr-code/qr-code.module';
import { SharedUserServiceModule } from 'src/external-services/shared-user-service/shared-user-service.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([User, PointPaymentQr]),
    SharedModule,
    QrCodeModule,
    // Buoc 9.7: vi xu + danh tinh nguoi quet QR o shared-user.
    SharedUserServiceModule,
  ],
  controllers: [QrPaymentController],
  providers: [QrPaymentService, UserUtils],
  exports: [QrPaymentService],
})
export class QrPaymentModule {}
