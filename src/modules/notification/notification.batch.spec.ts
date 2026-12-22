import { NotificationService } from './notification.service';

const setup = (count: number, send: jest.Mock) => {
  const prisma: any = {
    user: { findMany: jest.fn().mockResolvedValue([{ id: 1 }]) },
    userDevice: { findMany: jest.fn().mockResolvedValue(Array.from({ length: count }, (_, i) => ({ fcmToken: `t${i}` }))), update: jest.fn() },
    notification: { create: jest.fn() },
    $transaction: jest.fn().mockResolvedValue([{}]),
  };
  return new NotificationService(prisma, { messaging: { sendEachForMulticast: send } } as any);
};
const news: any = { titleUz: 'a', titleRu: 'a', messageUz: 'b', messageRu: 'b', type: 'SYSTEM' };
const ok = (m: any) => Promise.resolve({ successCount: m.tokens.length, failureCount: 0, responses: [] });

describe('push to many devices', () => {
  it.each([[3, [3]], [500, [500]], [1201, [500, 500, 201]]])('%i devices go in batches of at most 500', async (n, sizes) => {
    const send = jest.fn(ok);
    expect((await setup(n, send as any).adminBroadcast(news)).sent).toBe(n);
    expect(send.mock.calls.map(([m]) => m.tokens.length)).toEqual(sizes);
    expect(new Set(send.mock.calls.flatMap(([m]) => m.tokens)).size).toBe(n);
  });

  it('a failed batch does not stop the next one', async () => {
    const send = jest.fn(ok);
    send.mockRejectedValueOnce(new Error('network'));
    expect((await setup(700, send as any).adminBroadcast(news)).sent).toBe(200);
  });
});
