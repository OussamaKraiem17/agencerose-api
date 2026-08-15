ALTER TABLE "Agency"
  ADD COLUMN "publicPhone" TEXT,
  ADD COLUMN "publicEmail" TEXT,
  ADD COLUMN "websiteUrl" TEXT;

CREATE TABLE "AgencyLocation" (
  "id" TEXT NOT NULL,
  "agencyId" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "address" TEXT NOT NULL,
  "phone" TEXT,
  "latitude" DOUBLE PRECISION,
  "longitude" DOUBLE PRECISION,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AgencyLocation_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AgencyLocation_agencyId_idx" ON "AgencyLocation"("agencyId");
ALTER TABLE "AgencyLocation" ADD CONSTRAINT "AgencyLocation_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "AgencyLocation" ("id", "agencyId", "label", "address", "createdAt", "updatedAt")
SELECT
  (md5(random()::text || clock_timestamp()::text || "id"))::uuid::text,
  "id",
  'Siège',
  "address",
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "Agency"
WHERE "address" IS NOT NULL AND length(trim("address")) > 0;
