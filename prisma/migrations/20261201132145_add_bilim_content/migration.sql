-- CreateTable
CREATE TABLE "CoachingTip" (
    "id" SERIAL NOT NULL,
    "key" VARCHAR(20),
    "category" VARCHAR(16) NOT NULL,
    "sourceKey" VARCHAR(40),
    "titleUz" VARCHAR(300) NOT NULL,
    "titleRu" VARCHAR(300) NOT NULL,
    "bodyUz" TEXT NOT NULL,
    "bodyRu" TEXT NOT NULL,
    "cues" JSONB,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CoachingTip_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BilimStage" (
    "id" SERIAL NOT NULL,
    "key" VARCHAR(20),
    "ages" VARCHAR(16) NOT NULL,
    "titleUz" VARCHAR(200) NOT NULL,
    "titleRu" VARCHAR(200) NOT NULL,
    "goalUz" TEXT NOT NULL,
    "goalRu" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BilimStage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BilimPrinciple" (
    "id" SERIAL NOT NULL,
    "key" VARCHAR(20),
    "titleUz" VARCHAR(200) NOT NULL,
    "titleRu" VARCHAR(200) NOT NULL,
    "ideaUz" TEXT NOT NULL,
    "ideaRu" TEXT NOT NULL,
    "tips" JSONB,
    "sources" JSONB,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BilimPrinciple_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BilimSource" (
    "id" SERIAL NOT NULL,
    "key" VARCHAR(40) NOT NULL,
    "title" VARCHAR(300) NOT NULL,
    "author" VARCHAR(200) NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BilimSource_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CoachingTip_key_key" ON "CoachingTip"("key");

-- CreateIndex
CREATE INDEX "CoachingTip_category_idx" ON "CoachingTip"("category");

-- CreateIndex
CREATE UNIQUE INDEX "BilimStage_key_key" ON "BilimStage"("key");

-- CreateIndex
CREATE UNIQUE INDEX "BilimPrinciple_key_key" ON "BilimPrinciple"("key");

-- CreateIndex
CREATE UNIQUE INDEX "BilimSource_key_key" ON "BilimSource"("key");
