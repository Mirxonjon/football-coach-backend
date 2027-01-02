import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { JwtService } from '@nestjs/jwt';
import { PhoneRequestOtpDto } from '@/types/auth/phone-request-otp.dto';
import { PhoneVerifyOtpDto } from '@/types/auth/phone-verify-otp.dto';
import { EmailRegisterDto } from '@/types/auth/email-register.dto';
import { EmailLoginDto } from '@/types/auth/email-login.dto';
import { GoogleAuthDto } from '@/types/auth/google-auth.dto';
import { TelegramAuthDto } from '@/types/auth/telegram-auth.dto';
import { verifyInitData } from './telegram-init-data';
import { helloText } from '../telegram-app/reminder';
import { tellTelegram } from '../telegram-app/tell-telegram';
import { ForgotPasswordEmailDto } from '@/types/auth/forgot-password-email.dto';
import { ResetPasswordTokenDto } from '@/types/auth/reset-password-token.dto';
import { AuthTokens, DeviceInfo } from '@/types/auth/tokens.type';
import * as bcrypt from 'bcryptjs';
import * as crypto from 'crypto';
import { OtpService } from './otp.service';
import { SmsService } from './sms.service';
import { RateLimit } from '@/common/utils/rate-limit';
import { freeTrial } from '@/modules/subscription/free-trial';
import { OAuth2Client } from 'google-auth-library';

const ACCESS_EXPIRES_SECONDS = (() => {
  const v = process.env.ACCESS_TOKEN_TTL || '15m';
  if (v.endsWith('m')) return parseInt(v) * 60;
  if (v.endsWith('h')) return parseInt(v) * 3600;
  if (v.endsWith('s')) return parseInt(v);
  const n = parseInt(v);
  return isNaN(n) ? 15 * 60 : n;
})();
const REFRESH_EXPIRES_DAYS = parseInt(process.env.REFRESH_TOKEN_TTL_DAYS || '30');
/** An exchanged refresh token still works this long: the answer may have been lost on the way. */
const REFRESH_GRACE_MS = 2 * 60_000;
const sha256 = (s: string) => crypto.createHash('sha256').update(s).digest('hex');

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private googleClient: OAuth2Client;

  // Web (regular user) and Admin panel use SEPARATE Google OAuth client IDs.
  // Each id_token's `aud` claim must match the client id that issued it, so we
  // verify against the matching audience per flow.
  private readonly googleWebClientId =
    process.env.GOOGLE_WEB_CLIENT_ID || process.env.GOOGLE_CLIENT_ID || '';
  private readonly googleAdminClientId =
    process.env.GOOGLE_ADMIN_CLIENT_ID || process.env.GOOGLE_CLIENT_ID || '';

  constructor(
    private prisma: PrismaService,
    private jwt: JwtService,
    private otpService: OtpService,
    private smsService: SmsService,
  ) {
    // The OAuth2Client object itself does not enforce aud — we pass `audience`
    // to verifyIdToken explicitly per call. Constructor arg is only used when
    // exchanging codes (not our flow), so any of the configured ids is fine.
    this.googleClient = new OAuth2Client(
      this.googleWebClientId || this.googleAdminClientId,
    );
    if (!this.googleWebClientId) {
      this.logger.warn(
        'GOOGLE_WEB_CLIENT_ID is not set — /auth/google will reject every token',
      );
    }
    if (!this.googleAdminClientId) {
      this.logger.warn(
        'GOOGLE_ADMIN_CLIENT_ID is not set — /admin/google will reject every token',
      );
    }
  }

  /** Wrong passwords for one account from one address. */
  private readonly badLogins = new RateLimit(10, 15 * 60_000);

  /** Counts a password attempt; a correct password clears the count. */
  private countLogin(login: string, device: DeviceInfo): string {
    const key = `${login.toLowerCase()}|${device?.ip ?? ''}`;
    if (!this.badLogins.take(key)) {
      throw new HttpException('Too many attempts. Try again in 15 minutes.', HttpStatus.TOO_MANY_REQUESTS);
    }
    return key;
  }

  // ─── Phone OTP ───────────────────────────────────────────────

  async phoneRequestOtp(dto: PhoneRequestOtpDto) {
    await this.otpService.assertRateLimit(dto.phone);

    const user = await this.prisma.user.findUnique({ where: { phone: dto.phone } });
    const code = await this.otpService.generateAndStoreOtp(dto.phone, user?.id);

    this.logger.log(
      `[PHONE-OTP] request userId=${user?.id ?? 'new'}`,
    );

    try {
      await this.smsService.sendOtp(dto.phone, code);
    } catch (e: any) {
      this.logger.warn(
        `[PHONE-OTP] sms send failed err=${e?.message}`,
      );
    }

    return { ttlSec: parseInt(process.env.OTP_TTL_MINUTES || '5') * 60 };
  }

  async phoneVerifyOtp(dto: PhoneVerifyOtpDto, device: DeviceInfo) {
    const ok = await this.otpService.verifyOtp(dto.phone, dto.code);
    if (!ok) {
      this.logger.warn(
        `[PHONE-OTP] ✗ invalid code`,
      );
      throw new UnauthorizedException('Invalid or expired OTP');
    }

    let user = await this.prisma.user.findUnique({ where: { phone: dto.phone } });
    const isNew = !user;
    if (!user) {
      const role = await this.ensureRole('USER');
      user = await this.prisma.user.create({
        data: { phone: dto.phone, roleId: role.id, isVerified: true, ...(await freeTrial(this.prisma)) },
      });
    } else if (!user.isActive) {
      this.logger.warn(`[PHONE-OTP] ✗ deactivated userId=${user.id}`);
      throw new UnauthorizedException('Account deactivated');
    } else if (!user.isVerified) {
      await this.prisma.user.update({ where: { id: user.id }, data: { isVerified: true } });
    }

    const tokens = await this.issueTokensAndPersistSession(user.id, device);
    this.logger.log(
      `[PHONE-OTP] ✓ login userId=${user.id} ${isNew ? '(new user)' : ''}`,
    );
    return { ...tokens, user: this.sanitizeUser(user) };
  }

  // ─── Email ───────────────────────────────────────────────────

  async emailRegister(dto: EmailRegisterDto, device: DeviceInfo) {
    const existing = await this.userByEmail(dto.email);
    if (existing) {
      this.logger.warn(`[EMAIL-REG] ✗ already exists`);
      throw new ConflictException('Email already registered');
    }

    const role = await this.ensureRole('USER');
    const hash = await bcrypt.hash(dto.password, 12);
    const user = await this.prisma.user.create({
      data: {
        phone: `unset_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        email: dto.email,
        password: hash,
        firstName: dto.firstName,
        lastName: dto.lastName,
        isVerified: true,
        roleId: role.id,
        ...(await freeTrial(this.prisma)),
      },
    });

    const tokens = await this.issueTokensAndPersistSession(user.id, device);
    this.logger.log(
      `[EMAIL-REG] ✓ new user userId=${user.id}`,
    );
    return { ...tokens, user: this.sanitizeUser(user) };
  }

  async emailLogin(dto: EmailLoginDto, device: DeviceInfo) {
    const attempt = this.countLogin(dto.email, device);
    const user = await this.userByEmail(dto.email);
    if (!user || !user.password) {
      this.logger.warn(
        `[EMAIL-LOGIN] ✗ not found / no password`,
      );
      throw new UnauthorizedException('Invalid credentials');
    }
    if (!user.isActive) {
      this.logger.warn(
        `[EMAIL-LOGIN] ✗ deactivated userId=${user.id}`,
      );
      throw new UnauthorizedException('Account deactivated');
    }

    const match = await bcrypt.compare(dto.password, user.password);
    if (!match) {
      this.logger.warn(
        `[EMAIL-LOGIN] ✗ wrong password userId=${user.id}`,
      );
      throw new UnauthorizedException('Invalid credentials');
    }
    this.badLogins.clear(attempt);

    const tokens = await this.issueTokensAndPersistSession(user.id, device);
    this.logger.log(
      `[EMAIL-LOGIN] ✓ userId=${user.id}`,
    );
    return { ...tokens, user: this.sanitizeUser(user) };
  }

  /** Phones like to write "Ali@gmail.com": the case of an email does not matter, an exact match wins. */
  private async userByEmail(email: string) {
    const same = (await this.prisma.user.findMany({
      where: { email: { equals: email, mode: 'insensitive' } },
      include: { role: true },
      orderBy: { id: 'asc' },
      // the database reads "_" and "%" as wildcards here, so the match is checked again
    })).filter((u) => u.email?.toLowerCase() === email.toLowerCase());
    return same.find((u) => u.email === email) ?? same[0] ?? null;
  }

  // ─── Google ──────────────────────────────────────────────────

  async googleAuth(dto: GoogleAuthDto, device: DeviceInfo) {
    this.logger.log(
      `[GOOGLE] attempt idToken.len=${dto.idToken?.length ?? 0}`,
    );

    let payload;
    try {
      // Decode header (without verifying) to log token's aud — helps when the
      // frontend uses the wrong client_id and we need to spot the mismatch.
      const tokenAud = peekIdTokenAud(dto.idToken);
      this.logger.log(
        `[GOOGLE] expected aud=${this.googleWebClientId || '<empty>'} | token aud=${tokenAud ?? '<unparseable>'}`,
      );

      const ticket = await this.googleClient.verifyIdToken({
        idToken: dto.idToken,
        audience: this.googleWebClientId,
      });
      payload = ticket.getPayload();
    } catch (e: any) {
      this.logger.warn(
        `[GOOGLE] ✗ token verify failed err=${e?.message}`,
      );
      throw new UnauthorizedException('Invalid Google token');
    }

    if (!payload || !payload.sub) {
      this.logger.warn(`[GOOGLE] ✗ empty payload`);
      throw new UnauthorizedException('Invalid Google token');
    }

    this.logger.log(
      `[GOOGLE] token ok emailVerified=${payload.email_verified}`,
    );

    let user = await this.prisma.user.findUnique({ where: { googleId: payload.sub } });
    let action: 'login' | 'linked' | 'registered' = 'login';

    if (!user && payload.email) {
      // An address Google has not confirmed proves nothing about who owns the account behind it.
      if (!payload.email_verified) throw new UnauthorizedException('Google email is not verified');
      const found = await this.userByEmail(payload.email);
      if (found) {
        // Emails are not confirmed at sign-up, so somebody else may have made this account and know its
        // password. Google proves who the owner is: the old password and sign-ins stop working.
        // Admin accounts are made by hand and keep their password.
        const isAdmin = found.role?.name === 'ADMIN';
        [user] = await this.prisma.$transaction([
          this.prisma.user.update({
            where: { id: found.id },
            data: {
              googleId: payload.sub,
              avatarUrl: found.avatarUrl ?? payload.picture,
              // whole seconds, like `iat` in the tokens
              ...(isAdmin ? {} : { password: null, tokensFrom: new Date(Math.floor(Date.now() / 1000) * 1000) }),
            },
          }),
          ...(isAdmin ? [] : [this.prisma.session.deleteMany({ where: { userId: found.id } })]),
        ]);
        action = 'linked';
      }
    }

    if (!user) {
      const role = await this.ensureRole('USER');
      user = await this.prisma.user.create({
        data: {
          phone: `google_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          email: payload.email,
          googleId: payload.sub,
          firstName: payload.given_name,
          lastName: payload.family_name,
          avatarUrl: payload.picture,
          isVerified: true,
          roleId: role.id,
          ...(await freeTrial(this.prisma)),
        },
      });
      action = 'registered';
    }

    if (!user.isActive) {
      this.logger.warn(
        `[GOOGLE] ✗ deactivated userId=${user.id}`,
      );
      throw new UnauthorizedException('Account deactivated');
    }

    const tokens = await this.issueTokensAndPersistSession(user.id, device);
    this.logger.log(
      `[GOOGLE] ✓ ${action} userId=${user.id}`,
    );
    // the site shows a new coach where to start
    return { ...tokens, user: this.sanitizeUser(user), isNew: action === 'registered' };
  }

  // ─── Telegram Mini App ───────────────────────────────────────

  /** the Telegram user behind signed Mini App data (the bot token is the key) */
  private telegramUser(initData: string) {
    const token = process.env.TELEGRAM_BOT_TOKEN;
    if (!token) throw new UnauthorizedException('Telegram sign-in is not set up');
    const u = verifyInitData(initData, token);
    if (!u) throw new UnauthorizedException('Invalid Telegram data');
    return u;
  }

  /**
   * Sign in from the Mini App. The account linked to this Telegram user signs in; without one,
   * `create` makes a new account, otherwise 404 lets the app offer "I already have an account".
   */
  async telegramAuth(dto: TelegramAuthDto, device: DeviceInfo) {
    const tg = this.telegramUser(dto.initData);
    let user = await this.prisma.user.findUnique({ where: { telegramId: tg.id } });
    let action: 'login' | 'registered' = 'login';
    if (!user) {
      if (!dto.create) throw new NotFoundException('Telegram account is not linked');
      const role = await this.ensureRole('USER');
      user = await this.prisma.user.create({
        data: {
          phone: `tg_${tg.id}`,
          telegramId: tg.id,
          firstName: tg.firstName,
          lastName: tg.lastName,
          avatarUrl: tg.photoUrl,
          language: tg.lang === 'ru' ? 'RU' : 'UZ',
          isVerified: true,
          roleId: role.id,
          ...(dto.notify ? { telegramNotifyAt: new Date() } : {}),
          ...(await freeTrial(this.prisma)),
        },
      });
      action = 'registered';
      if (dto.notify) void this.telegramHello(user.id, tg);
    }
    if (!user.isActive) throw new UnauthorizedException('Account deactivated');
    const tokens = await this.issueTokensAndPersistSession(user.id, device);
    this.logger.log(`[TELEGRAM] ✓ ${action} userId=${user.id}`);
    return { ...tokens, user: this.sanitizeUser(user) };
  }

  /** The bot's first message. Not awaited by the sign-in; if the bot may not write, the messages are off again. */
  private async telegramHello(userId: number, tg: { id: string; lang?: string }) {
    try {
      const hello = helloText(tg.lang === 'ru' ? 'ru' : 'uz');
      if ((await tellTelegram(process.env.TELEGRAM_BOT_TOKEN!, tg.id, hello.text, hello.buttons)) === 'blocked') {
        await this.prisma.user.update({ where: { id: userId }, data: { telegramNotifyAt: null } });
      }
    } catch (e: any) {
      this.logger.error(`Telegram hello failed userId=${userId}: ${e?.message}`);
    }
  }

  /** Link the signed-in account to the Telegram user who opened the Mini App. */
  async telegramLink(userId: number, dto: TelegramAuthDto) {
    const tg = this.telegramUser(dto.initData);
    const other = await this.prisma.user.findUnique({ where: { telegramId: tg.id } });
    if (other && other.id !== userId) throw new ConflictException('This Telegram account is linked to another account');
    const me = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!me) throw new NotFoundException('User not found');
    if (me.telegramId === tg.id) return this.sanitizeUser(me);
    // Never swap the Telegram of an account silently: whoever holds the linked Telegram can sign in to it.
    if (me.telegramId) throw new ConflictException('This account is linked to another Telegram account');
    // The condition repeats the check inside the update, so two parallel requests cannot both link.
    const { count } = await this.prisma.user.updateMany({
      where: { id: userId, telegramId: null },
      data: { telegramId: tg.id },
    });
    if (!count) throw new ConflictException('This account is linked to another Telegram account');
    return this.sanitizeUser(me);
  }

  // ─── Refresh / Logout ────────────────────────────────────────

  async refresh(refreshToken: string, device: DeviceInfo): Promise<AuthTokens> {
    let payload: any;
    try {
      payload = this.jwt.verify(refreshToken, {
        secret: process.env.JWT_SECRET || process.env.JWT_SECRET_KEY || 'secret-key',
      });
    } catch {
      this.logger.warn(
        `[REFRESH] ✗ invalid/expired jwt`,
      );
      throw new UnauthorizedException('Invalid refresh token');
    }

    const session = await this.findSession(refreshToken, payload);
    if (!session) {
      this.logger.warn(`[REFRESH] ✗ no session match userId=${payload.sub}`);
      throw new UnauthorizedException('Invalid refresh token');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: { isActive: true },
    });
    if (!user?.isActive) {
      this.logger.warn(`[REFRESH] ✗ deactivated userId=${payload.sub}`);
      throw new UnauthorizedException('Account deactivated');
    }

    const now = Date.now();
    // Kept for the grace time. An old-style session keeps its hash until it expires, so its token cannot come back.
    await this.prisma.session.updateMany({ where: { id: session.id, replacedAt: null }, data: { replacedAt: new Date(now) } });
    await this.prisma.session.deleteMany({
      where: {
        userId: payload.sub,
        OR: [
          { expiresAt: { lt: new Date(now) } },
          { replacedAt: { lt: new Date(now - REFRESH_GRACE_MS) }, NOT: { refreshToken: { startsWith: '$2' } } },
        ],
      },
    });
    this.logger.log(
      `[REFRESH] ✓ userId=${payload.sub} sessionId=${session.id}`,
    );
    return this.issueTokensAndPersistSession(payload.sub, device);
  }

  /** The session this refresh token belongs to; null when it was exchanged before or never existed. */
  private async findSession(refreshToken: string, payload: { sub: number; jti?: string }) {
    const tokenHash = sha256(refreshToken);
    const byHash = async () => {
      const s = await this.prisma.session.findUnique({ where: { tokenHash } });
      const usable = s && (!s.replacedAt || s.replacedAt.getTime() > Date.now() - REFRESH_GRACE_MS);
      return { known: !!s, session: usable ? s : null };
    };
    const { known, session } = await byHash();
    if (known || payload.jti) return session;

    // Tokens made before `tokenHash` have no `jti`. Their bcrypt hash covers only the first 72 bytes, so it
    // matches any old token of this user: each old session is taken over by one token, once.
    const old = await this.prisma.session.findMany({
      where: { userId: payload.sub, tokenHash: null },
      orderBy: { createdAt: 'desc' },
    });
    for (const s of old) {
      if (!(await bcrypt.compare(refreshToken, s.refreshToken))) continue;
      try {
        const { count } = await this.prisma.session.updateMany({ where: { id: s.id, tokenHash: null }, data: { tokenHash } });
        if (count) return s;
      } catch (e: any) {
        if (e?.code !== 'P2002') throw e; // the same token, sent twice at once: the other request took it
        return (await byHash()).session;
      }
    }
    return (await byHash()).session;
  }

  async logout(userId: number) {
    const res = await this.prisma.session.deleteMany({ where: { userId } });
    this.logger.log(`[LOGOUT] userId=${userId} sessionsRemoved=${res.count}`);
  }

  // ─── Admin-only login (STRICT: never creates a user) ─────────
  /**
   * Admin login by phone + password. Unlike user sign-in flows, this NEVER
   * auto-creates a user and NEVER upgrades anyone. The account must already
   * exist with role ADMIN, otherwise 401 is returned.
   */
  async adminLogin(
    dto: { phone?: string; email?: string; password: string },
    device: DeviceInfo,
  ) {
    if (!dto.phone && !dto.email) {
      throw new UnauthorizedException('Provide phone or email');
    }
    const attempt = this.countLogin(dto.email || dto.phone!, device);

    const user = dto.email
      ? await this.prisma.user.findUnique({
          where: { email: dto.email },
          include: { role: true },
        })
      : await this.prisma.user.findUnique({
          where: { phone: dto.phone! },
          include: { role: true },
        });


    if (!user || !user.password) {
      this.logger.warn(
        `[ADMIN-LOGIN] ✗ not found`,
      );
      throw new UnauthorizedException('Invalid credentials');
    }
    if (!user.isActive) {
      this.logger.warn(`[ADMIN-LOGIN] ✗ deactivated userId=${user.id}`);
      throw new UnauthorizedException('Account deactivated');
    }
    if (user.role?.name !== 'ADMIN') {
      this.logger.warn(
        `[ADMIN-LOGIN] ✗ not an admin userId=${user.id} role=${user.role?.name}`,
      );
      throw new UnauthorizedException('Admin access required');
    }

    const match = await bcrypt.compare(dto.password, user.password);
    if (!match) {
      this.logger.warn(
        `[ADMIN-LOGIN] ✗ wrong password userId=${user.id}`,
      );
      throw new UnauthorizedException('Invalid credentials');
    }
    this.badLogins.clear(attempt);

    const tokens = await this.issueTokensAndPersistSession(user.id, device);
    this.logger.log(
      `[ADMIN-LOGIN] ✓ userId=${user.id} via=${dto.email ? 'email' : 'phone'}`,
    );
    return { ...tokens, user: this.sanitizeUser(user) };
  }

  /**
   * Admin Google login. Verifies the ID token, then requires the resolved
   * user to already exist with role ADMIN. Will NOT create a new user and
   * will NOT promote a regular user — unknown emails are rejected outright.
   */
  async adminGoogleAuth(dto: GoogleAuthDto, device: DeviceInfo) {
    this.logger.log(
      `[ADMIN-GOOGLE] attempt`,
    );

    let payload;
    try {
      const ticket = await this.googleClient.verifyIdToken({
        idToken: dto.idToken,
        audience: this.googleAdminClientId,
      });
      payload = ticket.getPayload();
    } catch (e: any) {
      this.logger.warn(
        `[ADMIN-GOOGLE] ✗ token verify failed err=${e?.message}`,
      );
      throw new UnauthorizedException({
        error: 'INVALID_GOOGLE_TOKEN',
        message: 'Invalid or expired Google token',
      });
    }
    if (!payload?.sub) {
      throw new UnauthorizedException({
        error: 'INVALID_GOOGLE_TOKEN',
        message: 'Invalid Google token',
      });
    }

    // Strict lookup — googleId first, then email fallback. Never create.
    let user = await this.prisma.user.findUnique({
      where: { googleId: payload.sub },
      include: { role: true },
    });
    if (!user && payload.email && payload.email_verified) {
      user = await this.prisma.user.findUnique({
        where: { email: payload.email },
        include: { role: true },
      });
    }

    if (!user) {
      this.logger.warn(
        `[ADMIN-GOOGLE] ✗ unknown account`,
      );
      throw new UnauthorizedException({
        error: 'ADMIN_NOT_FOUND',
        message: 'No admin account linked to this Google account',
      });
    }
    if (!user.isActive) {
      this.logger.warn(`[ADMIN-GOOGLE] ✗ deactivated userId=${user.id}`);
      throw new UnauthorizedException({
        error: 'ACCOUNT_DEACTIVATED',
        message: 'Account deactivated',
      });
    }
    if (user.role?.name !== 'ADMIN') {
      this.logger.warn(
        `[ADMIN-GOOGLE] ✗ not an admin userId=${user.id} role=${user.role?.name}`,
      );
      throw new ForbiddenException({
        error: 'NOT_ADMIN',
        message: 'This account does not have admin access',
      });
    }

    // Link googleId on the admin account if this is the first Google login.
    if (!user.googleId) {
      await this.prisma.user.update({
        where: { id: user.id },
        data: { googleId: payload.sub },
      });
      this.logger.log(
        `[ADMIN-GOOGLE] linked google sub to admin userId=${user.id}`,
      );
    }

    const tokens = await this.issueTokensAndPersistSession(user.id, device);
    this.logger.log(
      `[ADMIN-GOOGLE] ✓ userId=${user.id}`,
    );
    return { ...tokens, user: this.sanitizeUser(user) };
  }

  // ─── Password forgot / reset ─────────────────────────────────

  async forgotPassword(_dto: ForgotPasswordEmailDto) {
    // TODO: add PasswordResetToken model to Prisma schema (not in baseline).
    // For now, password reset via email is not available; clients should use phone + OTP flow.
    throw new BadRequestException('Password reset via email is not enabled yet — use phone OTP');
  }

  async resetPassword(_dto: ResetPasswordTokenDto) {
    // TODO: add PasswordResetToken model to Prisma schema (not in baseline).
    throw new BadRequestException('Password reset via email is not enabled yet — use phone OTP');
  }

  // ─── Helpers ─────────────────────────────────────────────────

  private async issueTokensAndPersistSession(
    userId: number,
    device: DeviceInfo,
  ): Promise<AuthTokens> {
    const secret = process.env.JWT_SECRET || process.env.JWT_SECRET_KEY || 'secret-key';
    const accessToken = await this.jwt.signAsync(
      { sub: userId },
      { expiresIn: ACCESS_EXPIRES_SECONDS, secret },
    );
    const refreshToken = await this.jwt.signAsync(
      { sub: userId, type: 'refresh', jti: crypto.randomUUID() },
      { expiresIn: `${REFRESH_EXPIRES_DAYS}d`, secret },
    );

    const tokenHash = sha256(refreshToken);
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + REFRESH_EXPIRES_DAYS);

    await this.prisma.session.create({
      data: {
        userId,
        refreshToken: tokenHash,
        tokenHash,
        ipAddress: device.ip,
        userAgent: device.userAgent,
        expiresAt,
      },
    });

    return { accessToken, refreshToken, expiresIn: ACCESS_EXPIRES_SECONDS };
  }

  private async ensureRole(name: 'USER' | 'ADMIN') {
    let role = await this.prisma.role.findUnique({ where: { name } as any });
    if (!role) role = await this.prisma.role.create({ data: { name } });
    return role;
  }

  private sanitizeUser(user: any) {
    return {
      id: user.id,
      phone: user.phone?.startsWith('unset_') || user.phone?.startsWith('google_') || user.phone?.startsWith('tg_') ? null : user.phone,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      avatarUrl: user.avatarUrl,
      isVerified: user.isVerified,
    };
  }
}

/**
 * Decode a Google id_token's payload WITHOUT verifying signature, just to
 * extract the `aud` claim for diagnostic logging. Never trust this value for
 * auth decisions — the real verification happens via google-auth-library.
 */
function peekIdTokenAud(idToken: string): string | null {
  try {
    const parts = idToken.split('.');
    if (parts.length < 2) return null;
    const payload = JSON.parse(
      Buffer.from(parts[1], 'base64').toString('utf8'),
    );
    return typeof payload?.aud === 'string' ? payload.aud : null;
  } catch {
    return null;
  }
}
