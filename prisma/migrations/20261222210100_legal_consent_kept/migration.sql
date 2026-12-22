-- A document somebody agreed to cannot be deleted together with the consents.
ALTER TABLE "UserConsent" DROP CONSTRAINT "UserConsent_documentId_fkey";
ALTER TABLE "UserConsent" ADD CONSTRAINT "UserConsent_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "LegalDocument"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- One active document per type. Prisma's schema cannot describe a partial index, so it lives only here.
CREATE UNIQUE INDEX "LegalDocument_one_active_per_type" ON "LegalDocument"("type") WHERE "isActive";
