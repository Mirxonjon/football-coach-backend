-- CreateEnum
CREATE TYPE "SeasonBlockKind" AS ENUM ('PREP', 'COMP', 'TRANS');

-- CreateTable
CREATE TABLE "SeasonPlan" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "title" VARCHAR(200) NOT NULL DEFAULT 'Mavsum rejasi',
    "ageCategoryId" INTEGER,
    "startDate" DATE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SeasonPlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SeasonBlock" (
    "id" SERIAL NOT NULL,
    "seasonPlanId" INTEGER NOT NULL,
    "kind" "SeasonBlockKind" NOT NULL,
    "titleUz" VARCHAR(200),
    "titleRu" VARCHAR(200),
    "weeks" INTEGER NOT NULL DEFAULT 1,
    "focusUz" TEXT,
    "focusRu" TEXT,
    "sequenceOrder" INTEGER NOT NULL,

    CONSTRAINT "SeasonBlock_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SeasonPlan_userId_idx" ON "SeasonPlan"("userId");

-- CreateIndex
CREATE INDEX "SeasonBlock_seasonPlanId_idx" ON "SeasonBlock"("seasonPlanId");

-- AddForeignKey
ALTER TABLE "SeasonPlan" ADD CONSTRAINT "SeasonPlan_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SeasonPlan" ADD CONSTRAINT "SeasonPlan_ageCategoryId_fkey" FOREIGN KEY ("ageCategoryId") REFERENCES "AgeCategory"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SeasonBlock" ADD CONSTRAINT "SeasonBlock_seasonPlanId_fkey" FOREIGN KEY ("seasonPlanId") REFERENCES "SeasonPlan"("id") ON DELETE CASCADE ON UPDATE CASCADE;
