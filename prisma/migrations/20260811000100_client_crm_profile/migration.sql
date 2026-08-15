ALTER TABLE "AgencyContact"
ADD COLUMN "birthday" DATE,
ADD COLUMN "whatsapp" TEXT,
ADD COLUMN "clientType" TEXT,
ADD COLUMN "familySize" INTEGER,
ADD COLUMN "importantThings" TEXT,
ADD COLUMN "requirementTransactionType" TEXT,
ADD COLUMN "propertyTypeNeeded" TEXT,
ADD COLUMN "urgency" TEXT,
ADD COLUMN "preferredLocation" TEXT,
ADD COLUMN "bedroomsNeeded" TEXT,
ADD COLUMN "bathroomsNeeded" TEXT,
ADD COLUMN "furnishedPreference" TEXT,
ADD COLUMN "generatorPreference" TEXT,
ADD COLUMN "parkingPreference" TEXT,
ADD COLUMN "otherRequirements" TEXT,
ADD COLUMN "leadSource" TEXT,
ADD COLUMN "priority" TEXT,
ADD COLUMN "salesStage" TEXT,
ADD COLUMN "decisionMaker" BOOLEAN,
ADD COLUMN "nextFollowUpAt" TIMESTAMP(3),
ADD COLUMN "preferredContact" TEXT;

CREATE INDEX "AgencyContact_agencyId_salesStage_idx" ON "AgencyContact"("agencyId", "salesStage");
CREATE INDEX "AgencyContact_agencyId_nextFollowUpAt_idx" ON "AgencyContact"("agencyId", "nextFollowUpAt");
