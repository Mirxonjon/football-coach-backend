-- AlterTable
ALTER TABLE "Player" ADD COLUMN     "birthDate" DATE,
ADD COLUMN     "foot" VARCHAR(2),
ADD COLUMN     "goals" JSONB,
ADD COLUMN     "medical" TEXT,
ADD COLUMN     "note" TEXT,
ADD COLUMN     "parentName" VARCHAR(200),
ADD COLUMN     "parentPhone" VARCHAR(40),
ADD COLUMN     "position" VARCHAR(8);

-- CreateTable
CREATE TABLE "PlayerEval" (
    "id" SERIAL NOT NULL,
    "playerId" INTEGER NOT NULL,
    "date" DATE NOT NULL,
    "tests" JSONB,
    "marks" JSONB,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlayerEval_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PlayerEval_playerId_idx" ON "PlayerEval"("playerId");

-- CreateIndex
CREATE UNIQUE INDEX "PlayerEval_playerId_date_key" ON "PlayerEval"("playerId", "date");

-- AddForeignKey
ALTER TABLE "PlayerEval" ADD CONSTRAINT "PlayerEval_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE CASCADE ON UPDATE CASCADE;
