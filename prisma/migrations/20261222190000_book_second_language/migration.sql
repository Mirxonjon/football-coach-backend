-- A book in two languages on one card: new columns only, nothing existing is changed.
ALTER TABLE "Book" ADD COLUMN IF NOT EXISTS "altFileUrl" TEXT;
ALTER TABLE "Book" ADD COLUMN IF NOT EXISTS "altFileLang" VARCHAR(2);
ALTER TABLE "Book" ADD COLUMN IF NOT EXISTS "altTotalPages" INTEGER;
ALTER TABLE "BookProgress" ADD COLUMN IF NOT EXISTS "altLastPage" INTEGER NOT NULL DEFAULT 0;
