-- CreateEnum
CREATE TYPE "SessionStatus" AS ENUM ('DRAFT', 'PLANNED', 'DONE');

-- AlterTable
ALTER TABLE "TrainingSession" ADD COLUMN     "scheduledDate" DATE,
ADD COLUMN     "status" "SessionStatus" NOT NULL DEFAULT 'DRAFT';

-- CreateIndex
CREATE INDEX "TrainingSession_scheduledDate_idx" ON "TrainingSession"("scheduledDate");
