import { Logger } from '@nestjs/common';

// Lop khong co `this.logger` (vi du TransactionManagerService) phai dung
// logger du phong. KHONG dung chung mot instance: Logger cua Nest khi da bind
// context thi in tham so thu hai thanh MOT DONG MESSAGE RIENG, lam mat context.
// Vi vay moi context mot instance rieng, va goi khong kem tham so context.
// Nguong coi la cham. Vuot nguong thi ghi o muc `log` (luon hien) de con
// quan sat duoc toc do that ma khong phai bat LOG_LEVEL=debug; duoi nguong
// thi chi ghi o muc `debug`. Doi bang LOG_SLOW_MS.
const SLOW_MS = Number(process.env.LOG_SLOW_MS ?? 1000);

// LOG_SLOW_MS=0 nghia la ghi lai MOI lan goi o muc `log`, ca BEGIN lan END.
// Can thiet vi dong SLOW chi duoc ghi khi method KET THUC: mot method treo 40
// phut se im lang suot 40 phut do. BEGIN khong co END di kem la dau hieu duy
// nhat cua mot method dang treo.
const TRACE_ALL = SLOW_MS <= 0;

const fallbackLoggers = new Map<string, Logger>();
function fallbackFor(context: string): Logger {
  let logger = fallbackLoggers.get(context);
  if (!logger) {
    logger = new Logger(context);
    fallbackLoggers.set(context, logger);
  }
  return logger;
}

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
      const own: any = (this as any)?.logger;
      const startedAt = Date.now();

      // Logger cua lop nhan context o tham so cuoi; logger du phong da bind
      // san context nen goi khong kem.
      const debug = (message: string) =>
        own?.debug
          ? own.debug(message, context)
          : fallbackFor(context).debug(message);
      const info = (message: string) => {
        if (own?.log) {
          own.log(message, context);
        } else {
          fallbackFor(context).log(message);
        }
      };
      // Cham thi ghi o muc `warn` cho no mau vang, noi bat giua bien log xanh
      // cua cac dong nghiep vu. `warn` van hien o muc `info` nen khong can bat
      // them gi.
      const warn = (message: string) => {
        if (own?.warn) {
          own.warn(message, context);
        } else {
          fallbackFor(context).warn(message);
        }
      };
      // Ket thuc: cham thi `log` (luon hien), nhanh thi `debug` (mac dinh tat).
      const done = () => {
        const elapsed = Date.now() - startedAt;
        if (TRACE_ALL) {
          info(`END in ${elapsed}ms`);
        } else if (elapsed >= SLOW_MS) {
          warn(`SLOW ${elapsed}ms`);
        } else {
          debug(`END in ${elapsed}ms`);
        }
      };
      const fail = (error: any) => {
        const message = `FAILED after ${Date.now() - startedAt}ms: ${
          error?.message ?? error
        }`;
        if (own?.error) {
          own.error(message, error?.stack, context);
        } else {
          fallbackFor(context).error(message, error?.stack);
        }
      };

      if (TRACE_ALL) {
        info('BEGIN');
      } else {
        debug('BEGIN');
      }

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
            done();
            return value;
          },
          (error: any) => {
            fail(error);
            throw error;
          },
        );
      }

      done();
      return result;
    };

    // Giu lai TEN HAM. Gan ham vo danh vao member expression thi JS khong suy
    // ra ten, nen `descriptor.value.name` thanh chuoi rong. Rat nhieu method
    // trong repo dung `${Lop.name}.${this.method.name}` de dung context cho
    // log thu cong - mat ten la context tut thanh "[ProductAnalysisService.]".
    Object.defineProperty(descriptor.value, 'name', {
      value: String(propertyKey),
      configurable: true,
    });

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
