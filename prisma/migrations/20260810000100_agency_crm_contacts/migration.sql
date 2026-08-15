CREATE TYPE "AgencyContactType" AS ENUM ('CLIENT', 'OWNER');

CREATE TABLE "AgencyContact" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "type" "AgencyContactType" NOT NULL,
    "fullName" TEXT NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AgencyContact_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AgencyContact_agencyId_type_idx" ON "AgencyContact"("agencyId", "type");
CREATE INDEX "AgencyContact_agencyId_fullName_idx" ON "AgencyContact"("agencyId", "fullName");
CREATE INDEX "AgencyContact_agencyId_email_idx" ON "AgencyContact"("agencyId", "email");
CREATE INDEX "AgencyContact_agencyId_phone_idx" ON "AgencyContact"("agencyId", "phone");

ALTER TABLE "AgencyContact" ADD CONSTRAINT "AgencyContact_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;
