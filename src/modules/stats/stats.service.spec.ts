import { StatsService } from './stats.service';

/** Every count and sum must leave the sample accounts out, or made-up money shows up as income. */
it('overview, plans and top books never count the sample accounts', async () => {
  const wheres: Record<string, any[]> = {};
  const model = (name: string) =>
    new Proxy({}, {
      get: (_t, op) => (args: any = {}) => {
        (wheres[name] ??= []).push(args.where);
        if (op === 'aggregate') return Promise.resolve({ _sum: { amount: 1 } });
        if (op === 'groupBy') return Promise.resolve([{ bookId: 1, telegramId: 'x', _count: { bookId: 2 }, _sum: {} }]);
        if (op === 'findMany') return Promise.resolve([{ id: 1, titleUz: 'a', titleRu: 'b' }]);
        return Promise.resolve(3);
      },
    });
  const prisma: any = new Proxy({}, { get: (_t, name: string) => (name === '$queryRaw' ? async () => [{ returned: 1, of: 2 }] : model(name)) });
  const service = new StatsService(prisma);

  const o = await service.getOverview();
  await service.getSubscriptionsByPlan();
  const [top] = await service.getTopBooks();

  for (const name of ['walletTransaction', 'subscription', 'userBook', 'aiChat', 'aiBookChat']) {
    for (const w of wheres[name]) expect(w.user.phone.notIn).toContain('+998902222222');
  }
  for (const w of wheres.user.slice(0, 4)) expect(w).toMatchObject({ role: { name: 'USER' }, phone: { notIn: expect.any(Array) } });
  expect(o.engagement.aiChatsTotal).toBe(6); // both kinds of chat
  expect(o.engagement).toMatchObject({ returnedCoaches: 1, returnedOf: 2 });
  expect(top).toMatchObject({ purchaseCount: 2, salesCount: 2 });
});
