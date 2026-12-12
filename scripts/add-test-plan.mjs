// To'lov tizimini jonli tekshirish uchun 1000 so'mlik 1 oylik test tarif.
// Idempotent: titleUz bo'yicha topsa yangilaydi, bo'lmasa yaratadi.
// Ishga tushirish: node scripts/add-test-plan.mjs    (lokal yoki konteyner ichida)
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';

if (!process.env.DATABASE_URL) {
  const u = encodeURIComponent(process.env.DB_USERNAME ?? '');
  const p = encodeURIComponent(process.env.DB_PASSWORD ?? '');
  process.env.DATABASE_URL = `postgresql://${u}:${p}@${process.env.DB_HOST || 'localhost'}:${process.env.DB_PORT || '5432'}/${process.env.DATABASE}`;
}

const db = new PrismaClient();

const data = {
  titleUz: 'Test tarif',
  titleRu: 'Тестовый тариф',
  descriptionUz: "To'lov tizimini tekshirish uchun vaqtinchalik tarif — 1 oylik to'liq kirish",
  descriptionRu: 'Временный тариф для проверки оплаты — полный доступ на 1 месяц',
  durationDays: 30,
  discountType: 'NONE',
  basePrice: 1000,
  discountPercent: 0,
  fixedDiscountPrice: null,
  isActive: true,
  features: [
    { uz: "To'lovni sinash uchun", ru: 'Для проверки оплаты' },
    { uz: "1 oylik to'liq kirish", ru: 'Полный доступ на 1 месяц' },
  ],
};

const existing = await db.subscriptionPlan.findFirst({ where: { titleUz: data.titleUz } });
const plan = existing
  ? await db.subscriptionPlan.update({ where: { id: existing.id }, data })
  : await db.subscriptionPlan.create({ data });

console.log(`✅ ${existing ? 'Yangilandi' : 'Yaratildi'}: #${plan.id} ${plan.titleUz} — ${plan.basePrice} so'm / ${plan.durationDays} kun`);
await db.$disconnect();
