CREATE TABLE "InternalCrmClient" (
    "id" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "whatsapp" TEXT,
    "birthday" DATE,
    "nationality" TEXT,
    "company" TEXT,
    "role" TEXT,
    "clientType" TEXT,
    "familySize" INTEGER,
    "importantThings" TEXT,
    "requirementTransactionType" TEXT,
    "propertyTypeNeeded" TEXT,
    "urgency" TEXT,
    "preferredLocation" TEXT,
    "budgetMin" DECIMAL(14,2),
    "budgetMax" DECIMAL(14,2),
    "currency" "Currency" NOT NULL DEFAULT 'USD',
    "bedroomsNeeded" INTEGER,
    "bathroomsNeeded" INTEGER,
    "furnishedPreference" TEXT,
    "generatorPreference" TEXT,
    "parkingPreference" TEXT,
    "leadSource" TEXT,
    "priority" TEXT,
    "salesStage" TEXT,
    "decisionMaker" BOOLEAN NOT NULL DEFAULT false,
    "nextFollowUpAt" TIMESTAMP(3),
    "preferredContact" TEXT,
    "notes" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InternalCrmClient_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "InternalCrmClient_fullName_idx" ON "InternalCrmClient"("fullName");
CREATE INDEX "InternalCrmClient_email_idx" ON "InternalCrmClient"("email");
CREATE INDEX "InternalCrmClient_phone_idx" ON "InternalCrmClient"("phone");
CREATE INDEX "InternalCrmClient_updatedAt_idx" ON "InternalCrmClient"("updatedAt");
