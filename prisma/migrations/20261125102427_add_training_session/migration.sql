-- CreateEnum
CREATE TYPE "SessionPhase" AS ENUM ('WARMUP', 'MAIN', 'COOLDOWN');

-- CreateTable
CREATE TABLE "TrainingSession" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "title" VARCHAR(200) NOT NULL DEFAULT 'Mashg''ulot',
    "ageCategoryId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TrainingSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TrainingSessionItem" (
    "id" SERIAL NOT NULL,
    "sessionId" INTEGER NOT NULL,
    "phase" "SessionPhase" NOT NULL,
    "drillId" INTEGER,
    "titleUz" VARCHAR(200),
    "titleRu" VARCHAR(200),
    "durationMin" INTEGER,
    "notesUz" TEXT,
    "notesRu" TEXT,
    "sequenceOrder" INTEGER NOT NULL,

    CONSTRAINT "TrainingSessionItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TrainingSession_userId_idx" ON "TrainingSession"("userId");

-- CreateIndex
CREATE INDEX "TrainingSessionItem_sessionId_idx" ON "TrainingSessionItem"("sessionId");

-- CreateIndex
CREATE INDEX "TrainingSessionItem_drillId_idx" ON "TrainingSessionItem"("drillId");

-- AddForeignKey
ALTER TABLE "TrainingSession" ADD CONSTRAINT "TrainingSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainingSession" ADD CONSTRAINT "TrainingSession_ageCategoryId_fkey" FOREIGN KEY ("ageCategoryId") REFERENCES "AgeCategory"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainingSessionItem" ADD CONSTRAINT "TrainingSessionItem_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "TrainingSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainingSessionItem" ADD CONSTRAINT "TrainingSessionItem_drillId_fkey" FOREIGN KEY ("drillId") REFERENCES "Drill"("id") ON DELETE SET NULL ON UPDATE CASCADE;
