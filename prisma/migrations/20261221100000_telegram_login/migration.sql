-- Telegram Mini App sign-in: additive only — one nullable column and its unique index.
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "telegramId" VARCHAR(20);
CREATE UNIQUE INDEX IF NOT EXISTS "User_telegramId_key" ON "User"("telegramId");
