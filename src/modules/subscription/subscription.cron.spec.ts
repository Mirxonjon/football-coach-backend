import { SubscriptionCron } from './subscription.cron';

it('auto-renewal asks only for active accounts and leaves the other conditions as they were', async () => {
  const findMany = jest.fn().mockResolvedValue([]);
  await new SubscriptionCron({ subscription: { findMany } } as any, {} as any, {} as any).run();
  expect(findMany.mock.calls[0][0].where).toEqual({
    isActive: true, autoPay: true, cardId: { not: null }, user: { isActive: true },
    endDate: { gte: expect.any(Date), lte: expect.any(Date) },
  });
});
