import { RateLimit } from '@/common/utils/rate-limit';
import { AccessTokenStrategy } from './strategies/access-token.strategy';
import { OtpService } from './otp.service';
import * as bcrypt from 'bcryptjs';

it('the limit counts per key, frees up with time and on clear', () => {
  const r = new RateLimit(2, 1000);
  expect([r.take('a', 0), r.take('a', 1), r.take('a', 2), r.take('b', 2)]).toEqual([true, true, false, true]);
  expect(r.take('a', 1000)).toBe(true); // the hit at 0 is out of the window
  expect(r.take('a', 1000)).toBe(false);
  r.clear('a');
  expect(r.take('a', 1000)).toBe(true);
});

it('access tokens from before the account was taken back do not work, new ones do', async () => {
  const s = new AccessTokenStrategy({ user: { findUnique: jest.fn().mockResolvedValue({ isActive: true, tokensFrom: new Date(100_000) }) } } as any);
  await expect(s.validate({ sub: 7, iat: 99 })).rejects.toThrow('Invalid token');
  expect(await s.validate({ sub: 7, iat: 100 })).toEqual({ sub: 7, id: 7 });
});

it('a code dies after 5 wrong guesses, also when they come at once', async () => {
  const row = { id: 1, code: await bcrypt.hash('12345', 4), isUsed: false, attempts: 0 };
  const otpCode = {
    findMany: jest.fn(async ({ where }: any) => (!row.isUsed && row.attempts < where.attempts.lt ? [{ ...row }] : [])),
    updateMany: jest.fn(async ({ where, data }: any) => {
      if (where.id !== 1 || row.isUsed || row.attempts >= where.attempts.lt) return { count: 0 };
      row.attempts += data.attempts.increment;
      return { count: 1 };
    }),
    update: jest.fn(async () => { row.isUsed = true; }),
  };
  const otp = new OtpService({ otpCode } as any);
  const compare = jest.spyOn(bcrypt, 'compare');
  const wrong = await Promise.all(Array.from({ length: 20 }, () => otp.verifyOtp('+998', '00000')));
  expect(wrong.some(Boolean)).toBe(false);
  expect(compare).toHaveBeenCalledTimes(5);
  expect(await otp.verifyOtp('+998', '12345')).toBe(false);
  row.attempts = 4;
  otpCode.updateMany.mockImplementation(async () => ({ count: 1 }));
  expect(await otp.verifyOtp('+998', '12345')).toBe(true);
});
