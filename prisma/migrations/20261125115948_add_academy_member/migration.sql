-- CreateTable
CREATE TABLE "AcademyMember" (
    "id" SERIAL NOT NULL,
    "ownerId" INTEGER NOT NULL,
    "email" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AcademyMember_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AcademyMember_ownerId_idx" ON "AcademyMember"("ownerId");

-- CreateIndex
CREATE INDEX "AcademyMember_email_idx" ON "AcademyMember"("email");

-- CreateIndex
CREATE UNIQUE INDEX "AcademyMember_ownerId_email_key" ON "AcademyMember"("ownerId", "email");

-- AddForeignKey
ALTER TABLE "AcademyMember" ADD CONSTRAINT "AcademyMember_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
