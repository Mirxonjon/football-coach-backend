import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { AccessService } from './access.service';

/** After JwtAuthGuard: only a coach with paid access (own subscription, trial, academy) or an admin passes. */
@Injectable()
export class PremiumGuard implements CanActivate {
  constructor(private readonly access: AccessService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    if (await this.access.hasPaidAccess(ctx.switchToHttp().getRequest().user.sub)) return true;
    throw new ForbiddenException('Premium is needed');
  }
}
