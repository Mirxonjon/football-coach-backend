-- Parents in Telegram and the group-fee ledger (Murabbiy module): four new tables, nothing existing is touched.
CREATE TABLE IF NOT EXISTS "ParentInvite" (
    "id" SERIAL NOT NULL,
    "playerId" INTEGER NOT NULL,
    "code" VARCHAR(40) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ParentInvite_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "ParentInvite_playerId_key" ON "ParentInvite"("playerId");
CREATE UNIQUE INDEX IF NOT EXISTS "ParentInvite_code_key" ON "ParentInvite"("code");

CREATE TABLE IF NOT EXISTS "ParentLink" (
    "id" SERIAL NOT NULL,
    "playerId" INTEGER NOT NULL,
    "telegramId" VARCHAR(32) NOT NULL,
    "name" VARCHAR(200),
    "lang" VARCHAR(2) NOT NULL DEFAULT 'uz',
    "blocked" BOOLEAN NOT NULL DEFAULT false,
    "consentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ParentLink_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "ParentLink_playerId_telegramId_key" ON "ParentLink"("playerId", "telegramId");
CREATE INDEX IF NOT EXISTS "ParentLink_telegramId_idx" ON "ParentLink"("telegramId");

CREATE TABLE IF NOT EXISTS "ParentMessage" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "playerId" INTEGER,
    "type" VARCHAR(12) NOT NULL,
    "ref" VARCHAR(40) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ParentMessage_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "ParentMessage_userId_createdAt_idx" ON "ParentMessage"("userId", "createdAt");
CREATE INDEX IF NOT EXISTS "ParentMessage_playerId_type_ref_idx" ON "ParentMessage"("playerId", "type", "ref");

CREATE TABLE IF NOT EXISTS "LedgerItem" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "pfKey" VARCHAR(40) NOT NULL,
    "data" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "LedgerItem_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "LedgerItem_userId_pfKey_key" ON "LedgerItem"("userId", "pfKey");

DO $$ BEGIN
  ALTER TABLE "ParentInvite" ADD CONSTRAINT "ParentInvite_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "ParentLink" ADD CONSTRAINT "ParentLink_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "ParentMessage" ADD CONSTRAINT "ParentMessage_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "ParentMessage" ADD CONSTRAINT "ParentMessage_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "LedgerItem" ADD CONSTRAINT "LedgerItem_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
