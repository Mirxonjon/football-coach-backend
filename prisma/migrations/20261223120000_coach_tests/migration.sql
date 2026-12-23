-- Tests a coach makes for their own players (Murabbiy module): one new table, nothing existing is touched.
CREATE TABLE IF NOT EXISTS "CoachTest" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "pfKey" VARCHAR(40) NOT NULL,
    "data" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CoachTest_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "CoachTest_userId_pfKey_key" ON "CoachTest"("userId", "pfKey");

DO $$ BEGIN
  ALTER TABLE "CoachTest" ADD CONSTRAINT "CoachTest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
