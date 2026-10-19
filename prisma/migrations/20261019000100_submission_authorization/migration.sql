CREATE TYPE "SubmissionPartnerRole" AS ENUM (
  'REALTOR',
  'COMMISSIONNAIRE',
  'AGENCY',
  'OWNER_REPRESENTATIVE',
  'OTHER'
);

CREATE TYPE "MarketingChannel" AS ENUM (
  'WEBSITE',
  'SOCIAL_MEDIA',
  'DIGITAL_ADVERTISING',
  'PROPERTY_PORTALS',
  'WHATSAPP',
  'CLIENT_BROCHURES'
);

CREATE TYPE "AddressVisibility" AS ENUM (
  'FULL_ADDRESS',
  'NEIGHBORHOOD_ONLY',
  'CONFIDENTIAL'
);

ALTER TABLE "Property" ADD COLUMN "buildingName" TEXT;

CREATE TABLE "PropertySubmissionAuthorization" (
  "id" TEXT NOT NULL,
  "propertyId" TEXT NOT NULL,
  "submittedById" TEXT,
  "fullName" TEXT NOT NULL,
  "agencyName" TEXT,
  "phone" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "role" "SubmissionPartnerRole" NOT NULL,
  "marketingChannels" "MarketingChannel"[] NOT NULL,
  "publicBuildingNameAllowed" BOOLEAN NOT NULL,
  "addressVisibility" "AddressVisibility" NOT NULL,
  "declarationAccepted" BOOLEAN NOT NULL DEFAULT false,
  "declarationVersion" TEXT NOT NULL,
  "acceptedAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PropertySubmissionAuthorization_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PropertySubmissionAuthorization_propertyId_key"
  ON "PropertySubmissionAuthorization"("propertyId");

ALTER TABLE "PropertySubmissionAuthorization"
  ADD CONSTRAINT "PropertySubmissionAuthorization_propertyId_fkey"
  FOREIGN KEY ("propertyId") REFERENCES "Property"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PropertySubmissionAuthorization"
  ADD CONSTRAINT "PropertySubmissionAuthorization_submittedById_fkey"
  FOREIGN KEY ("submittedById") REFERENCES "User"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
