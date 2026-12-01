-- CreateEnum
CREATE TYPE "DrillMediaType" AS ENUM ('ANIMATION', 'VIDEO', 'BOTH');

-- CreateTable
CREATE TABLE "Drill" (
    "id" SERIAL NOT NULL,
    "titleUz" VARCHAR(200) NOT NULL,
    "titleRu" VARCHAR(200) NOT NULL,
    "descriptionUz" TEXT,
    "descriptionRu" TEXT,
    "developsUz" TEXT,
    "developsRu" TEXT,
    "tipsUz" TEXT,
    "tipsRu" TEXT,
    "doseUz" TEXT,
    "doseRu" TEXT,
    "mediaType" "DrillMediaType" NOT NULL DEFAULT 'ANIMATION',
    "animation" JSONB,
    "videoUrl" TEXT,
    "thumbnailUrl" TEXT,
    "isFree" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "trainingCategoryId" INTEGER,
    "sourceId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Drill_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DrillFavorite" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "drillId" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DrillFavorite_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "_AgeCategoryToDrill" (
    "A" INTEGER NOT NULL,
    "B" INTEGER NOT NULL
);

-- CreateIndex
CREATE UNIQUE INDEX "Drill_sourceId_key" ON "Drill"("sourceId");

-- CreateIndex
CREATE INDEX "Drill_trainingCategoryId_idx" ON "Drill"("trainingCategoryId");

-- CreateIndex
CREATE INDEX "Drill_mediaType_idx" ON "Drill"("mediaType");

-- CreateIndex
CREATE INDEX "Drill_isFree_idx" ON "Drill"("isFree");

-- CreateIndex
CREATE INDEX "DrillFavorite_userId_idx" ON "DrillFavorite"("userId");

-- CreateIndex
CREATE INDEX "DrillFavorite_drillId_idx" ON "DrillFavorite"("drillId");

-- CreateIndex
CREATE UNIQUE INDEX "DrillFavorite_userId_drillId_key" ON "DrillFavorite"("userId", "drillId");

-- CreateIndex
CREATE UNIQUE INDEX "_AgeCategoryToDrill_AB_unique" ON "_AgeCategoryToDrill"("A", "B");

-- CreateIndex
CREATE INDEX "_AgeCategoryToDrill_B_index" ON "_AgeCategoryToDrill"("B");

-- AddForeignKey
ALTER TABLE "Drill" ADD CONSTRAINT "Drill_trainingCategoryId_fkey" FOREIGN KEY ("trainingCategoryId") REFERENCES "TrainingCategory"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DrillFavorite" ADD CONSTRAINT "DrillFavorite_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DrillFavorite" ADD CONSTRAINT "DrillFavorite_drillId_fkey" FOREIGN KEY ("drillId") REFERENCES "Drill"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_AgeCategoryToDrill" ADD CONSTRAINT "_AgeCategoryToDrill_A_fkey" FOREIGN KEY ("A") REFERENCES "AgeCategory"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_AgeCategoryToDrill" ADD CONSTRAINT "_AgeCategoryToDrill_B_fkey" FOREIGN KEY ("B") REFERENCES "Drill"("id") ON DELETE CASCADE ON UPDATE CASCADE;
