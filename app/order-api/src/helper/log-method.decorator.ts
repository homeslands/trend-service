import { Logger } from '@nestjs/common';

const fallbackLogger = new Logger('LogMethod');

/**
 * Ghi log vao/ra cua mot method kem context `[TenLop.tenMethod]`.
 *
 * Ly do: Nest ghi loi cua cron bang `this.logger.error(error)` (xem
 * @nestjs/schedule/dist/schedule.explorer.js:122) - khong kem ten cron, nen
 * log chi hien `[Scheduler] QueryFailedError: read ECONNRESET` va khong cach
 * nao biet cron nao hong. Cung van de voi moi promise bi reject xa noi goi.
 *
 * Muc log:
 *   BEGIN / END  -> debug  (mac dinh winston la `info` nen TAT, bat bang
 *                           LOG_LEVEL=debug khi can truy vet)
 *   FAILED       -> error  (LUON bat, kem context va stack)
 *
 * Khong ghi tham so hay ket qua - chi ghi method nao, bao lau, hong hay khong.
 *
 * Thu tu decorator: dat NGAY TREN method, DUOI @Cron/@OnEvent, de cac
 * decorator do gan metadata vao ban da boc:
 *
 *   @Cron(CronExpression.EVERY_MINUTE)
 *   @LogMethod()
 *   async lamViecGi() {}
 */
export function LogMethod(): MethodDecorator {
  return (
    target: any,
    propertyKey: string | symbol,
    descriptor: PropertyDescriptor,
  ) => {
    const original = descriptor.value;
    if (typeof original !== 'function') return descriptor;

    const context = `${target?.constructor?.name ?? 'Unknown'}.${String(
      propertyKey,
    )}`;

    descriptor.value = function (...args: any[]) {
      const logger: any = (this as any)?.logger ?? fallbackLogger;
      const startedAt = Date.now();
      const fail = (error: any) => {
        logger.error?.(
          `FAILED after ${Date.now() - startedAt}ms: ${error?.message ?? error}`,
          error?.stack,
          context,
        );
      };

      logger.debug?.('BEGIN', context);

      let result: any;
      try {
        result = original.apply(this, args);
      } catch (error) {
        fail(error);
        throw error;
      }

      // Giu nguyen tinh dong bo cua method dong bo: chi boc khi la promise.
      if (result && typeof result.then === 'function') {
        return result.then(
          (value: any) => {
            logger.debug?.(`END in ${Date.now() - startedAt}ms`, context);
            return value;
          },
          (error: any) => {
            fail(error);
            throw error;
          },
        );
      }

      logger.debug?.(`END in ${Date.now() - startedAt}ms`, context);
      return result;
    };

    // Chuyen metadata cua decorator da gan truoc do sang ban boc, phong truong
    // hop thu tu decorator khac du tinh (@Cron luu metadata tren function).
    const keys: any[] = (Reflect as any).getOwnMetadataKeys?.(original) ?? [];
    keys.forEach((key) =>
      (Reflect as any).defineMetadata(
        key,
        (Reflect as any).getOwnMetadata(key, original),
        descriptor.value,
      ),
    );

    return descriptor;
  };
}

/**
 * Boc TAT CA method cua mot lop bang LogMethod - mot dong thay vi mot dong
 * cho moi method.
 *
 *   @Injectable()
 *   @LogAllMethods()
 *   export class OrderService { ... }
 *
 * Luu y truoc khi dung rong:
 * - Class decorator chay SAU method decorator, nen metadata ma @Cron/@OnEvent
 *   da gan vao function goc duoc LogMethod chep sang ban boc. Van nen dat
 *   @LogMethod() thu cong cho cac method co decorator rieng de khoi phu thuoc
 *   vao buoc chep do.
 * - Bo qua constructor, getter/setter va thuoc tinh khong phai function.
 * - BEGIN/END o muc debug nen mac dinh khong sinh log; chi FAILED la luon ghi.
 */
export function LogAllMethods(): ClassDecorator {
  return (target: any) => {
    const prototype = target?.prototype;
    if (!prototype) return;

    for (const key of Object.getOwnPropertyNames(prototype)) {
      if (key === 'constructor') continue;
      const descriptor = Object.getOwnPropertyDescriptor(prototype, key);
      if (!descriptor || descriptor.get || descriptor.set) continue;
      if (typeof descriptor.value !== 'function') continue;

      LogMethod()(prototype, key, descriptor);
      Object.defineProperty(prototype, key, descriptor);
    }
  };
}
