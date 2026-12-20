import { PrismaService } from '@/modules/prisma/prisma.service';

/** Gift days added to an account's first paid subscription. The user site's texts name this number. */
export const FIRST_PURCHASE_BONUS_DAYS = 7;

/** Days to add for this successful payment: the gift once per account, 0 after that and on free plans. */
export async function firstPurchaseBonusDays(
  prisma: PrismaService,
  tx: { id: number; userId: number; amount: number },
): Promise<number> {
  if (tx.amount <= 0) return 0;
  const paidBefore = await prisma.walletTransaction.count({
    where: {
      userId: tx.userId,
      subscriptionsPlansId: { not: null },
      status: 'SUCCESS',
      amount: { gt: 0 },
      id: { not: tx.id },
    },
  });
  return paidBefore ? 0 : FIRST_PURCHASE_BONUS_DAYS;
}
