import { createHash } from 'crypto';
Object.assign(process.env, { CLICK_SECRET_KEY: 'k', CLICK_SERVICE_ID: '5', CLICK_MERCHANT_ID: '1', CLICK_MERCHANT_USER_ID: '2' });
import { ClickCallbackService } from './click-callback.service';
import { PaymentService } from './payment.service';
import { ClickProvider, isTokenDeadError } from './providers/click.provider';

describe('ClickProvider.charge: paid, refused or unknown', () => {
  const answer = (status: number, body: string) => () => Promise.resolve(new Response(body, { status }));
  const down = (code?: string) => () => Promise.reject(Object.assign(new TypeError('fetch failed'), { cause: { code } }));
  afterEach(() => jest.restoreAllMocks());
  it.each([
    ['error_code 0', answer(200, '{"error_code":0,"payment_id":7}'), true, undefined],
    ['refused by Click', answer(200, '{"error_code":-5017,"error_note":"x"}'), false, false],
    ['bad request', answer(400, ''), false, false],
    ['empty 200', answer(200, ''), false, true],
    ['html 200', answer(200, '<html>'), false, true],
    ['502', answer(502, '<html>'), false, true],
    ['connection cut', down('ECONNRESET'), false, true],
    ['never sent', down('ECONNREFUSED'), false, false],
  ])('%s', async (_n, fetchMock: any, success, unknown) => {
    jest.spyOn(global, 'fetch').mockImplementation(fetchMock);
    expect(await new ClickProvider().charge(1, 't', '1')).toMatchObject({ success, ...(unknown !== undefined && { unknown }) });
  });

  it('only a dead token disables the card, an HTTP 404 does not', () => {
    expect([isTokenDeadError('404', 'Not Found'), isTokenDeadError('-1', 'Сервис не найден')]).toEqual([false, false]);
    expect([isTokenDeadError('-5019'), isTokenDeadError('-1', 'Токен истек'), isTokenDeadError('-1', 'Карта не найдена')]).toEqual([true, true, true]);
  });
});

/** One payment in memory; updateMany changes it only when the status in `where` matches, as the database does. */
const setup = (row: any) => {
  const prisma: any = {
    $transaction: (fn: any) => fn(prisma),
    walletTransaction: {
      findUnique: jest.fn(async () => ({ ...row })),
      findUniqueOrThrow: jest.fn(async () => ({ ...row })),
      updateMany: jest.fn(async ({ where, data }) => (row.status === where.status ? (Object.assign(row, data), { count: 1 }) : { count: 0 })),
    },
    userBook: { findUnique: jest.fn().mockResolvedValue(null), create: jest.fn() },
  };
  return { prisma, row, service: new ClickCallbackService(prisma, new PaymentService(prisma, {} as any)) };
};
const sign = (d: any, key = 'k') => {
  const prep = d.action === 1 ? d.merchant_prepare_id : '';
  const s = `${d.click_trans_id}${d.service_id}${key}${d.merchant_trans_id}${prep}${d.amount}${d.action}${d.sign_time}`;
  return { ...d, sign_string: createHash('md5').update(s).digest('hex') };
};
const msg = (over = {}) => ({ click_trans_id: 77, service_id: 5, merchant_trans_id: '9', merchant_prepare_id: 9, amount: '1000', action: 1, sign_time: 't', error: 0, ...over });
const pending = () => ({ id: 9, userId: 2, bookId: 3, amount: 1000, status: 'PENDING' });

describe('Click COMPLETE', () => {
  it('gives the book, and a repeated message gives nothing more', async () => {
    const { service, prisma, row } = setup(pending());
    expect((await service.complete(sign(msg()))).error).toBe(0);
    expect([row.status, row.externalId]).toEqual(['SUCCESS', '77']);
    expect((await service.complete(sign(msg()))).error).toBe(-4);
    expect(prisma.userBook.create).toHaveBeenCalledTimes(1);
  });

  it('a cancelled payment is failed with -9 and cannot be completed later', async () => {
    const { service, prisma, row } = setup(pending());
    expect((await service.complete(sign(msg({ error: -5017 })))).error).toBe(-9);
    expect(row.status).toBe('FAILED');
    expect((await service.complete(sign(msg()))).error).toBe(-9);
    expect((await service.prepare(sign(msg({ action: 0 })))).error).toBe(-9);
    expect(prisma.userBook.create).not.toHaveBeenCalled();
  });

  it('rejects a wrong key, service, prepare id and amount', async () => {
    const { service, row } = setup(pending());
    const errors = [sign(msg(), ''), sign(msg({ service_id: 6 })), sign(msg({ merchant_prepare_id: 8 })), sign(msg({ amount: '1' }))];
    expect(await Promise.all(errors.map(async (m) => (await service.complete(m)).error))).toEqual([-1, -1, -6, -2]);
    expect(row.status).toBe('PENDING');
  });
});
