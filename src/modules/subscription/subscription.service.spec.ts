import { PaymentService } from '@/modules/payments/payment.service';
import { SubscriptionService } from './subscription.service';

const paid = { id: 6, isActive: true, durationDays: 30, discountType: 'NONE', basePrice: 99000, discountPercent: 0, fixedDiscountPrice: null };
const free = { ...paid, id: 5, durationDays: 7, basePrice: 0 };

/** active = running subscriptions, paidBefore = earlier paid transactions, usedFree = earlier rows of this free plan */
const setup = (plan: any, { active = [] as any[], paidBefore = 0, usedFree = 0, charged = true } = {}) => {
  let payment: any;
  let created: any;
  const prisma: any = {
    $transaction: (fn: any) => fn(prisma),
    $executeRaw: jest.fn(),
    subscriptionPlan: { findUnique: jest.fn().mockResolvedValue(plan) },
    card: { findFirst: jest.fn().mockResolvedValue({ id: 1, token: 't' }) },
    walletTransaction: {
      create: jest.fn(({ data }) => (payment = { id: 9, createdAt: new Date(), ...data })),
      update: jest.fn(({ data }) => Object.assign(payment, data)),
      updateMany: jest.fn(({ where, data }) => (payment.status === where.status ? (Object.assign(payment, data), { count: 1 }) : { count: 0 })),
      findFirst: jest.fn().mockResolvedValue(null),
      findUnique: jest.fn(() => payment),
      findUniqueOrThrow: jest.fn(() => payment),
      count: jest.fn().mockResolvedValue(paidBefore),
    },
    subscription: {
      findMany: jest.fn().mockResolvedValue(active),
      count: jest.fn().mockResolvedValue(usedFree),
      create: jest.fn(({ data }) => (created = { id: 4, ...data })),
      findUniqueOrThrow: jest.fn(() => created),
      updateMany: jest.fn(),
    },
  };
  const click: any = { charge: jest.fn().mockResolvedValue({ success: charged }) };
  return { prisma, click, service: new SubscriptionService(prisma, new PaymentService(prisma, click)) };
};
const days = (s: any) => Math.round((s.endDate - s.startDate) / 86_400_000);

describe('SubscriptionService.subscribe', () => {
  it('first paid purchase gets 7 gift days', async () => {
    const r = await setup(paid).service.subscribe(2, { planId: 6, cardId: 1 } as any);
    expect([days(r.subscription), r.bonusDays]).toEqual([37, 7]);
  });

  it('second paid purchase gets none', async () => {
    const r = await setup(paid, { paidBefore: 1 }).service.subscribe(2, { planId: 6, cardId: 1 } as any);
    expect([days(r.subscription), r.bonusDays]).toEqual([30, 0]);
  });

  it('free plan works once and gets no gift', async () => {
    const r = await setup(free).service.subscribe(2, { planId: 5 } as any);
    expect([days(r.subscription), r.bonusDays]).toEqual([7, 0]);
    await expect(setup(free, { usedFree: 1 }).service.subscribe(2, { planId: 5 } as any)).rejects.toThrow('bir marta');
  });

  it('a running free plan is replaced by the purchase, a paid one blocks it before any charge', async () => {
    const a = setup(paid, { active: [{ id: 3, subscriptionsPlan: free }] });
    await a.service.subscribe(2, { planId: 6, cardId: 1 } as any);
    expect(a.prisma.subscription.updateMany).toHaveBeenCalledWith({ where: { id: { in: [3] } }, data: { isActive: false } });

    const b = setup(paid, { active: [{ id: 4, subscriptionsPlan: paid }] });
    await expect(b.service.subscribe(2, { planId: 6, cardId: 1 } as any)).rejects.toThrow('already have');
    expect(b.click.charge).not.toHaveBeenCalled();
  });

  it('a failed charge keeps the free plan and creates nothing', async () => {
    const a = setup(paid, { active: [{ id: 3, subscriptionsPlan: free }], charged: false });
    await expect(a.service.subscribe(2, { planId: 6, cardId: 1 } as any)).rejects.toThrow();
    expect(a.prisma.subscription.updateMany).not.toHaveBeenCalled();
    expect(a.prisma.subscription.create).not.toHaveBeenCalled();
  });
});
