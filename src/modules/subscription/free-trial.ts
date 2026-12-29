import { Prisma } from '@prisma/client';

/** The free days every new account starts with, for `user.create({ data })`: saved together with the account. Nothing when no free plan is active. */
export async function freeTrial(
  prisma: Prisma.TransactionClient,
): Promise<{ subscriptions?: Prisma.SubscriptionUncheckedCreateNestedManyWithoutUserInput }> {
  const plan = await prisma.subscriptionPlan.findFirst({
    where: { isActive: true, basePrice: { lte: 0 } },
    orderBy: { id: 'asc' },
  });
  if (!plan) return {};
  const startDate = new Date();
  const endDate = new Date(startDate);
  endDate.setDate(endDate.getDate() + plan.durationDays);
  return { subscriptions: { create: { subscriptionsPlansId: plan.id, startDate, endDate } } };
}
