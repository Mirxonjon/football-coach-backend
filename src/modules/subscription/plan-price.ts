import { DiscountType } from '@prisma/client';

/** What a plan costs right now, discount included. */
export function planPrice(plan: {
  basePrice: number;
  discountType: DiscountType;
  discountPercent: number;
  fixedDiscountPrice: number | null;
}): number {
  switch (plan.discountType) {
    case 'PERCENTAGE':
      return Math.round(plan.basePrice * (1 - plan.discountPercent / 100) * 100) / 100;
    case 'FIXED_PRICE':
      return plan.fixedDiscountPrice ?? plan.basePrice;
    default:
      return plan.basePrice;
  }
}
