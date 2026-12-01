-- AlterTable
ALTER TABLE "TrainingSession" ADD COLUMN     "equipment" VARCHAR(300),
ADD COLUMN     "notes" TEXT,
ADD COLUMN     "place" VARCHAR(200),
ADD COLUMN     "scheduledTime" VARCHAR(5),
ADD COLUMN     "tasks" TEXT;
