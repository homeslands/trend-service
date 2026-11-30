import { NestFactory } from '@nestjs/core';
import { AppModule } from './app/app.module';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { corsOptions } from './config/cors.config';
import { NestExpressApplication } from '@nestjs/platform-express';
// import { otelSDK } from './otel';
import { sessionConfig } from './config/session.config';
import { Transport, MicroserviceOptions } from '@nestjs/microservices';
import { inspect } from 'util';
import { isAxiosError } from 'axios';

// Truoc day process chet lang le: khong co bay nao nen moi lan unhandled
// rejection la Swarm tao task moi, khong de lai dau vet nao de truy nguyen.
// Giu nguyen hanh vi (exit 1 -> restart_policy on-failure) nhung ghi log truoc.
//
// Dung inspect cho MOI loai loi, ke ca Error. `error.stack` chi co ten, message
// va cac dong `at`, nen mat het thuoc tinh rieng nhu `query`, `parameters`,
// `code` cua QueryFailedError - ma chinh dong `query:` trong dump mac dinh cua
// Node da chi ra product-analysis.service.ts:437 ngay 16/10. inspect in ca stack
// lan cac thuoc tinh do. Khong dung JSON.stringify: object co tham chieu vong -
// object cua driver DB hay response cua axios la hai vi du thuong gap - se lam
// no nem loi ngay ben trong chinh cai bay nay, va nguyen nhan mat luon.
// depth: 3 chan viec in ra mot object khong lo.
//
// Thoat ngay, khong hen gio: ConsoleLogger cua Nest ghi thang ra process.stderr,
// ma ghi vao pipe tren Linux la dong bo, nen dong log da roi khoi tien trinh
// truoc khi process.exit duoc goi. Cho them chi de tien trinh chay tiep trong
// trang thai Node coi la da hong - timer van no, callback I/O van chay. Neu sau
// nay gan transport bat dong bo (Loki, OTel) thi flush co chu dich bang
// shutdown(), dung quay lai dat mot khoang timeout doan mo.
function installCrashLogging(logger: Logger) {
  process.on('unhandledRejection', (reason) => {
    logger.error(`FATAL unhandledRejection: ${describeCrash(reason)}`);
    process.exit(1);
  });
  process.on('uncaughtException', (error) => {
    logger.error(`FATAL uncaughtException: ${describeCrash(error)}`);
    process.exit(1);
  });
}

// Loi axios mang theo config.headers (Authorization, token cua connector) va ca
// request goc; inspect se in nguyen token ra log, ke ca o depth mac dinh 2 cua
// Node. Voi loi axios chi giu nhung gi can de chan doan. Loi cua mysql2 va
// QueryFailedError khong mang theo config ket noi nen van in day du.
function describeCrash(value: unknown): string {
  if (isAxiosError(value)) {
    // Stack in truoc nhu mot loi binh thuong (dong dau da co ten va message);
    // de no trong object thi inspect in thanh chuoi co \n va dau + rat kho doc.
    const details = inspect(
      {
        code: value.code,
        method: value.config?.method,
        // Bo query string: co the mang token hay api key.
        url: value.config?.url?.split('?')[0],
        status: value.response?.status,
      },
      { depth: 3 },
    );
    return `${value.stack}\n${details}`;
  }
  return inspect(value, { depth: 3 });
}

async function bootstrap() {
  const logger = new Logger('Bootstrap');
  installCrashLogging(logger);
  // otelSDK.start();
  // rawBody: true - can thiet de InternalApiGuard tinh lai chu ky HMAC tu
  // dung rawBody, tranh sai lech do JSON re-serialize khac thu tu field.
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    rawBody: true,
  });

  const configService = app.get(ConfigService);
  const port = configService.get('PORT') || 8087;
  const version = configService.get('VERSION');
  const allowedOrigins = configService.get('ALLOWED_ORIGINS');

  app.connectMicroservice<MicroserviceOptions>({
    transport: Transport.RMQ,
    options: {
      urls: [process.env.RABBITMQ_URL || 'amqp://localhost:5672'],
      queue: 'trend_queue',
      // Buoc 9.2: durable o MOI ben khai cung queue, CUNG LUC. RabbitMQ tu choi
      // queue.declare khi `durable` lech queue dang co (PRECONDITION_FAILED) =>
      // service khong len. Queue `durable=false` con tren broker phai xoa trong
      // cua so phat hanh, truoc khi ban nay khoi dong.
      queueOptions: { durable: true },
    },
  });

  // Toan bo route, ke ca /internal/* deu mang tien to api/${version} -
  // client wrapper trong external-services/ tu ghep version vao path truoc
  // khi ky HMAC de khop voi path server that su nhan duoc.
  app.setGlobalPrefix(`api/${version}`);
  app.enableCors(corsOptions(allowedOrigins));
  app.enableShutdownHooks();

  const config = new DocumentBuilder()
    .setTitle('Order API')
    .setDescription('The Order API documentation')
    .setVersion('v1.0.0')
    .addBearerAuth()
    .build();
  const documentFactory = () => SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api/api-docs', app, documentFactory, {
    // jsonDocumentUrl: 'api/swagger/json',
    jsonDocumentUrl: 'swagger.json',
  });

  const trustProxyCount = configService.get<number>('TRUST_PROXY_COUNT');
  app.set('trust proxy', trustProxyCount);

  app.use(sessionConfig);

  await app.startAllMicroservices();

  logger.log(`Server running on port ${port}`);
  logger.log(`Swagger running at http://localhost:${port}/api/api-docs`);
  await app.listen(port);
}
bootstrap();
