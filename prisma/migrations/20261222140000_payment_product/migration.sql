-- What a payment is for, so it can be finished later (Click callback, status check, admin). New columns only, existing rows are not touched.
ALTER TABLE "WalletTransaction" ADD COLUMN IF NOT EXISTS "bookId" INTEGER;
ALTER TABLE "WalletTransaction" ADD COLUMN IF NOT EXISTS "subscriptionId" INTEGER;
ALTER TABLE "WalletTransaction" ADD COLUMN IF NOT EXISTS "autoPay" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "WalletTransaction" ADD COLUMN IF NOT EXISTS "cardLast4" VARCHAR(4);
