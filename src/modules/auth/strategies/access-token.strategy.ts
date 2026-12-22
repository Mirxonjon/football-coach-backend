import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { PrismaService } from '@/modules/prisma/prisma.service';

@Injectable()
export class AccessTokenStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(private readonly prisma: PrismaService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: process.env.JWT_SECRET || 'secret-key',
    });
  }

  async validate(payload: any) {
    // The 30-day refresh token is only for POST /auth/refresh, never for calling the API.
    if (payload.type === 'refresh') throw new UnauthorizedException('Invalid token');

    // Access tokens live long, so deactivating an account must work on tokens already issued.
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: { isActive: true, tokensFrom: true },
    });
    if (!user?.isActive) throw new UnauthorizedException('Account deactivated');

    if (user.tokensFrom && payload.iat * 1000 < user.tokensFrom.getTime()) throw new UnauthorizedException('Invalid token');

    return { sub: payload.sub, id: payload.sub };
  }
}
