import {
  CallHandler,
  ExecutionContext,
  Inject,
  Injectable,
  Logger,
  NestInterceptor,
} from '@nestjs/common';
import { WINSTON_MODULE_NEST_PROVIDER } from 'nest-winston';
import { Observable, tap } from 'rxjs';

// Cung nguong voi LogMethod. Request vuot nguong duoc ghi o muc `log` kem
// route va handler, de thay endpoint nao cham ma khong phai bat debug.
const SLOW_MS = Number(process.env.LOG_SLOW_MS ?? 1000);

/**
 * Gan context vao moi loi thoat ra tu controller.
 *
 * HttpExceptionFilter chi `@Catch(HttpException)`, nen loi khong phai
 * HttpException - vi du `QueryFailedError: read ECONNRESET` - roi xuong
 * ExceptionsHandler mac dinh cua Nest va duoc ghi la:
 *
 *   ERROR [ExceptionsHandler] read ECONNRESET
 *
 * Khong route, khong handler, khong cach nao biet endpoint nao hong. Day
 * dung la van de da gap tren prod ngay 15/10.
 *
 * Sau interceptor nay:
 *
 *   ERROR [ProductAnalysisController.getTopSellProductsByBranch]
 *     FAILED GET /api/latest/product-analysis/top-sell/branch/ba9355f797
 *     after 312ms: read ECONNRESET
 *
 * Chi ghi log roi nem lai - khong doi hanh vi, khong doi response.
 */
@Injectable()
export class ErrorContextInterceptor implements NestInterceptor {
  constructor(
    @Inject(WINSTON_MODULE_NEST_PROVIDER) private readonly logger: Logger,
  ) {}

  intercept(
    executionContext: ExecutionContext,
    next: CallHandler,
  ): Observable<any> {
    if (executionContext.getType() !== 'http') return next.handle();

    const request = executionContext.switchToHttp().getRequest();
    const context = `${executionContext.getClass().name}.${
      executionContext.getHandler().name
    }`;
    const startedAt = Date.now();

    const describe = () =>
      `${request?.method} ${request?.originalUrl ?? request?.url}`;

    return next.handle().pipe(
      tap({
        next: () => {
          const elapsed = Date.now() - startedAt;
          if (elapsed >= SLOW_MS) {
            this.logger.warn(`SLOW ${describe()} ${elapsed}ms`, context);
          }
        },
        error: (error) => {
          this.logger.error(
            `FAILED ${describe()} after ${Date.now() - startedAt}ms: ${
              error?.message ?? error
            }`,
            error?.stack,
            context,
          );
        },
      }),
    );
  }
}
