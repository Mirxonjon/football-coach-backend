-- New optional columns only: existing sessions, codes and users stay as they are.
ALTER TABLE "Session" ADD COLUMN IF NOT EXISTS "tokenHash" VARCHAR(64);
ALTER TABLE "Session" ADD COLUMN IF NOT EXISTS "replacedAt" TIMESTAMP(3);
CREATE UNIQUE INDEX IF NOT EXISTS "Session_tokenHash_key" ON "Session"("tokenHash");
ALTER TABLE "OtpCode" ADD COLUMN IF NOT EXISTS "attempts" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "tokensFrom" TIMESTAMP(3);
