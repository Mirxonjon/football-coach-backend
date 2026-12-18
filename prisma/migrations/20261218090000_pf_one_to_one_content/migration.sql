-- PF 1:1 port: additive only. New nullable/defaulted Drill columns + two new content tables.
ALTER TABLE "Drill" ADD COLUMN IF NOT EXISTS "diagram" VARCHAR(16);
ALTER TABLE "Drill" ADD COLUMN IF NOT EXISTS "bookKey" VARCHAR(40);
ALTER TABLE "Drill" ADD COLUMN IF NOT EXISTS "points" JSONB;
ALTER TABLE "Drill" ADD COLUMN IF NOT EXISTS "benefit" JSONB;
ALTER TABLE "Drill" ADD COLUMN IF NOT EXISTS "isActive" BOOLEAN NOT NULL DEFAULT true;
CREATE INDEX IF NOT EXISTS "Drill_isActive_idx" ON "Drill"("isActive");

CREATE TABLE IF NOT EXISTS "PlanTemplate" (
    "id" SERIAL NOT NULL,
    "key" VARCHAR(40) NOT NULL,
    "ages" VARCHAR(16) NOT NULL,
    "data" JSONB NOT NULL,
    "isFree" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PlanTemplate_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "PlanTemplate_key_key" ON "PlanTemplate"("key");
CREATE INDEX IF NOT EXISTS "PlanTemplate_ages_idx" ON "PlanTemplate"("ages");

CREATE TABLE IF NOT EXISTS "SeasonProgram" (
    "id" SERIAL NOT NULL,
    "key" VARCHAR(40) NOT NULL,
    "ages" VARCHAR(16) NOT NULL,
    "data" JSONB NOT NULL,
    "isFree" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "SeasonProgram_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "SeasonProgram_key_key" ON "SeasonProgram"("key");
CREATE INDEX IF NOT EXISTS "SeasonProgram_ages_idx" ON "SeasonProgram"("ages");
