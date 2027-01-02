-- Reminders from the Telegram bot: one nullable column and two new tables, no existing row is touched.
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "telegramNotifyAt" TIMESTAMP(3);

CREATE TABLE IF NOT EXISTS "TelegramConnect" (
    "userId" INTEGER NOT NULL,
    "codeHash" VARCHAR(64) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "TelegramConnect_pkey" PRIMARY KEY ("userId")
);
CREATE UNIQUE INDEX IF NOT EXISTS "TelegramConnect_codeHash_key" ON "TelegramConnect"("codeHash");

CREATE TABLE IF NOT EXISTS "TelegramMessage" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "kind" VARCHAR(20) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TelegramMessage_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "TelegramMessage_userId_kind_key" ON "TelegramMessage"("userId", "kind");

DO $$ BEGIN
  ALTER TABLE "TelegramConnect" ADD CONSTRAINT "TelegramConnect_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "TelegramMessage" ADD CONSTRAINT "TelegramMessage_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
