import { CallHandler, ExecutionContext, Injectable, Logger, NestInterceptor } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { concatMap, Observable } from 'rxjs';
import { ROLES_KEY } from '../auth/decorators/roles.decorator';
import { PrismaService } from '../prisma/prisma.service';

/** Notes every successful change made through an admin route. A failure to note it never fails the change. */
@Injectable()
export class AuditInterceptor implements NestInterceptor {
  private readonly logger = new Logger(AuditInterceptor.name);

  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  intercept(ctx: ExecutionContext, next: CallHandler): Observable<any> {
    if (ctx.getType() !== 'http') return next.handle();
    const req = ctx.switchToHttp().getRequest();
    const roles = this.reflector.getAllAndOverride<string[]>(ROLES_KEY, [ctx.getHandler(), ctx.getClass()]);
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method) || !roles?.includes('ADMIN')) return next.handle();

    // Read before the handler, which may change the body.
    const body = req.body;
    const fields = body && typeof body === 'object' && !Array.isArray(body) ? Object.keys(body).slice(0, 50) : [];
    return next.handle().pipe(
      concatMap(async (value) => {
        try {
          // A file's address may be a signed one: only the part before "?" is kept.
          const file = String(req.query.key ?? req.query.url ?? '').split('?')[0];
          const made = value?.data ?? value; // ResponseInterceptor may have wrapped it already
          const target = Object.values(req.params ?? {}).join('/') || file || made?.id || made?.key;
          await this.prisma.auditLog.create({
            data: {
              userId: req.user?.sub ?? null,
              method: req.method,
              route: String(req.route?.path ?? '').replace(/^\/v1/, '').slice(0, 200),
              target: target ? String(target).slice(0, 300) : null,
              fields: fields.map((f) => f.slice(0, 60)),
            },
          });
        } catch (e: any) {
          this.logger.error(`Not noted: ${req.method} ${req.route?.path}: ${e?.message}`);
        }
        return value;
      }),
    );
  }
}
