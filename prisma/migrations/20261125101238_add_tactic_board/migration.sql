-- CreateTable
CREATE TABLE "TacticBoard" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "title" VARCHAR(200) NOT NULL DEFAULT 'Taktik doska',
    "data" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TacticBoard_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TacticBoard_userId_idx" ON "TacticBoard"("userId");

-- AddForeignKey
ALTER TABLE "TacticBoard" ADD CONSTRAINT "TacticBoard_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
