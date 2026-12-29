import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import * as crypto from 'crypto';
import { AuthService } from './auth.service';
import { SmsService } from './sms.service';
import { AccessTokenStrategy } from './strategies/access-token.strategy';

const SECRET = 'test-secret';
const BOT = '1:test';
const env = { ...process.env };
beforeAll(() => { process.env.JWT_SECRET = SECRET; process.env.TELEGRAM_BOT_TOKEN = BOT; });
afterAll(() => { process.env = env; });

const jwt = new JwtService({});
const device = { ip: '1', userAgent: 't' };
const make = (user: any, other: any = null) => {
  const prisma: any = {
    user: {
      findUnique: jest.fn(({ where }) => Promise.resolve(where.telegramId ? other : user)),
      update: jest.fn(({ data }) => ({ ...user, ...data })),
      updateMany: jest.fn(({ where }) => ({ count: user && user.telegramId === where.telegramId ? 1 : 0 })),
    },
    session: {
      findUnique: jest.fn().mockResolvedValue(null), findMany: jest.fn().mockResolvedValue([]), create: jest.fn(),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }), deleteMany: jest.fn(),
    },
  };
  const otp: any = { verifyOtp: jest.fn().mockResolvedValue(true) };
  return { prisma, service: new AuthService(prisma, jwt, otp, {} as any) };
};

describe('access token', () => {
  const strategy = (user: any) => new AccessTokenStrategy({ user: { findUnique: jest.fn().mockResolvedValue(user) } } as any);
  it('an active user passes; a refresh token, a deactivated and a removed user do not', async () => {
    expect(await strategy({ isActive: true }).validate({ sub: 7 })).toEqual({ sub: 7, id: 7 });
    await expect(strategy({ isActive: true }).validate({ sub: 7, type: 'refresh' })).rejects.toThrow('Invalid token');
    await expect(strategy({ isActive: false }).validate({ sub: 7 })).rejects.toThrow('deactivated');
    await expect(strategy(null).validate({ sub: 7 })).rejects.toThrow('deactivated');
  });
});

describe('deactivated account', () => {
  const user = (isActive: boolean) => ({ id: 7, phone: '+998901234567', isVerified: true, isActive });

  it('cannot sign in with an SMS code, an active one can', async () => {
    const off = make(user(false));
    await expect(off.service.phoneVerifyOtp({ phone: '+998901234567', code: '1' } as any, device)).rejects.toThrow('deactivated');
    expect(off.prisma.session.create).not.toHaveBeenCalled();
    expect((await make(user(true)).service.phoneVerifyOtp({ phone: '+998901234567', code: '1' } as any, device)).accessToken).toBeTruthy();
  });

  it('cannot refresh and keeps its session row, an active one can', async () => {
    const token = jwt.sign({ sub: 7, type: 'refresh' }, { secret: SECRET, expiresIn: '1d' });
    const rows = [{ id: 3, refreshToken: await bcrypt.hash(token, 4) }];
    const off = make(user(false));
    off.prisma.session.findMany.mockResolvedValue(rows);
    await expect(off.service.refresh(token, device)).rejects.toThrow('deactivated');
    expect(off.prisma.session.deleteMany).not.toHaveBeenCalled();
    const on = make(user(true));
    on.prisma.session.findMany.mockResolvedValue(rows);
    expect((await on.service.refresh(token, device)).refreshToken).toBeTruthy();
  });
});

describe('telegram link', () => {
  const initData = (id: number) => {
    const p = new URLSearchParams({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id, first_name: 'T' }) });
    const check = [...p.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join('\n');
    const key = crypto.createHmac('sha256', 'WebAppData').update(BOT).digest();
    p.set('hash', crypto.createHmac('sha256', key).update(check).digest('hex'));
    return p.toString();
  };

  it('links an account without Telegram, repeats quietly, never replaces a linked Telegram', async () => {
    const fresh = make({ id: 7, telegramId: null });
    await fresh.service.telegramLink(7, { initData: initData(100) } as any);
    expect(fresh.prisma.user.updateMany).toHaveBeenCalledWith({ where: { id: 7, telegramId: null }, data: { telegramId: '100' } });

    const same = make({ id: 7, telegramId: '100' }, { id: 7 });
    await same.service.telegramLink(7, { initData: initData(100) } as any);
    expect(same.prisma.user.updateMany).not.toHaveBeenCalled();

    const linked = make({ id: 7, telegramId: '55' });
    await expect(linked.service.telegramLink(7, { initData: initData(100) } as any)).rejects.toThrow('another Telegram');
    expect(linked.prisma.user.updateMany).not.toHaveBeenCalled();
    expect(linked.prisma.user.update).not.toHaveBeenCalled();
  });
});

describe('sms', () => {
  it('writes neither the Eskiz password nor the code to the log', async () => {
    const out: string[] = [];
    const spies = (['log', 'warn', 'error'] as const).map((m) => jest.spyOn(console, m).mockImplementation((...a) => void out.push(a.join(' '))));
    // Nest's own logger writes here
    const std = (['stdout', 'stderr'] as const).map((k) => jest.spyOn(process[k], 'write').mockImplementation(((x: any) => { out.push(String(x)); return true; }) as any));
    const fetchSpy = jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ data: { token: 'tkn-secret' } }) } as any);
    const config: any = { get: (k: string) => (k === 'ESKIZ_PASSWORD' ? 'pass-secret' : 'mail@secret') };
    expect(await new SmsService(config).sendOtp('+998901234567', '54321')).toBe(true);
    [...spies, ...std].forEach((s) => s.mockRestore());
    expect(out.join('\n')).toContain('Eskiz SMS response');
    fetchSpy.mockRestore();
    expect(out.join('\n')).not.toMatch(/pass-secret|mail@secret|54321/);
  });
});

describe('the same email', () => {
  const row = (email: string, password: string | null = null) => ({ id: 7, email, password, isActive: true, googleId: null, role: { name: 'USER' } });
  const google = (found: any[], payload: any) => {
    const m = make(null);
    m.prisma.user.findMany = jest.fn().mockResolvedValue(found);
    m.prisma.user.update = jest.fn(({ data }) => ({ ...found[0], ...data }));
    m.prisma.user.create = jest.fn(({ data }) => ({ id: 8, isActive: true, ...data }));
    m.prisma.role = { findUnique: jest.fn().mockResolvedValue({ id: 1, name: 'USER' }), upsert: jest.fn().mockResolvedValue({ id: 1 }) };
    m.prisma.$transaction = jest.fn((x: any[]) => Promise.all(x));
    m.prisma.subscriptionPlan = { findFirst: jest.fn().mockResolvedValue({ id: 5, durationDays: 7 }) };
    (m.service as any).googleClient = { verifyIdToken: async () => ({ getPayload: () => ({ sub: 'g1', ...payload }) }) };
    return { ...m, go: () => m.service.googleAuth({ idToken: 'a.b.c' } as any, device) };
  };

  it('opens the coach\'s own account through Google, whatever the case it was typed in', async () => {
    const g = google([row('Ali@Gmail.com')], { email: 'ali@gmail.com', email_verified: true });
    expect((await g.go()).isNew).toBe(false);
    expect(g.prisma.user.update.mock.calls[0][0]).toMatchObject({ where: { id: 7 }, data: { googleId: 'g1', password: null } });
    expect(g.prisma.user.create).not.toHaveBeenCalled();
  });
  it('does not open it when Google has not confirmed the address', async () => {
    const g = google([row('ali@gmail.com')], { email: 'ali@gmail.com', email_verified: false });
    await expect(g.go()).rejects.toThrow('not verified');
    expect(g.prisma.user.update).not.toHaveBeenCalled();
  });
  it('is not a pattern: "a_i@" is somebody else than "ali@"', async () => {
    const g = google([row('ali@gmail.com')], { email: 'a_i@gmail.com', email_verified: true });
    expect((await g.go()).isNew).toBe(true);
    expect(g.prisma.user.update).not.toHaveBeenCalled();
    expect(g.prisma.user.create).toHaveBeenCalled();
  });
  it('a new account starts with the free days, and without a free plan it still opens', async () => {
    const g = google([], { email: 'new@gmail.com', email_verified: true });
    await g.go();
    const { subscriptionsPlansId, startDate, endDate } = g.prisma.user.create.mock.calls[0][0].data.subscriptions.create;
    expect([subscriptionsPlansId, Math.round((endDate - startDate) / 86_400_000)]).toEqual([5, 7]);
    g.prisma.subscriptionPlan.findFirst.mockResolvedValue(null);
    expect((await g.go()).isNew).toBe(true);
    expect(g.prisma.user.create.mock.calls[1][0].data.subscriptions).toBeUndefined();
  });
  it('signs in with a password in another case', async () => {
    const m = make(null);
    m.prisma.user.findMany = jest.fn().mockResolvedValue([row('ali@gmail.com', await bcrypt.hash('right-one', 4))]);
    expect((await m.service.emailLogin({ email: 'Ali@gmail.com', password: 'right-one' }, device)).accessToken).toBeTruthy();
  });
});
