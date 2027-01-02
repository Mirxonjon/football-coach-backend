import { expiryText, SubscriptionCron } from './subscription.cron';

it('auto-renewal asks only for active accounts and leaves the other conditions as they were', async () => {
  const findMany = jest.fn().mockResolvedValue([]);
  await new SubscriptionCron({ subscription: { findMany } } as any, {} as any, {} as any).run();
  expect(findMany.mock.calls[0][0].where).toEqual({
    isActive: true, autoPay: true, cardId: { not: null }, user: { isActive: true },
    endDate: { gte: expect.any(Date), lte: expect.any(Date) },
  });
});

describe('expiry notices', () => {
  const setup = (basePrice: number) => {
    const prisma: any = {
      subscription: {
        findMany: jest.fn().mockResolvedValue([{ id: 5, userId: 7, subscriptionsPlan: { basePrice, salePrice: null } }]),
        update: jest.fn(),
      },
    };
    const sendToUser = jest.fn();
    return { prisma, sendToUser, cron: new SubscriptionCron(prisma, {} as any, { sendToUser } as any) };
  };

  it('a trial that ended is told once, in both languages, unless a later subscription runs', async () => {
    const { prisma, sendToUser, cron } = setup(0);
    await cron.runEnded();
    const { where } = prisma.subscription.findMany.mock.calls[0][0];
    expect(where.endDate.lt.getTime()).toBeLessThanOrEqual(Date.now());
    expect(where.user.subscriptions.none).toEqual({ isActive: true, endDate: { gte: where.endDate.lt } });
    expect(where.OR).toEqual([{ lastExpiryNoticeDay: null }, { lastExpiryNoticeDay: { gt: 0 } }]);
    expect(sendToUser).toHaveBeenCalledWith(7, expect.objectContaining({
      title: 'Bepul sinovingiz tugadi', titleRu: 'Бесплатный период закончился',
    }));
    expect(prisma.subscription.update).toHaveBeenCalledWith({ where: { id: 5 }, data: { lastExpiryNoticeDay: 0 } });
  });

  it('only a paid subscription is told about auto-payment', () => {
    expect(expiryText(3, true).body).not.toContain("avto-to'lov");
    expect(expiryText(3, false).body).toContain("avto-to'lov");
    expect(expiryText(1, true).title).toBe('Bepul sinovingiz ertaga tugaydi');
  });
});
