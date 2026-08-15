-- CreateEnum
CREATE TYPE "InternalCrmFollowUpType" AS ENUM ('CALL', 'WHATSAPP', 'MEETING', 'VISIT', 'OWNER_CONFIRMATION', 'PAYMENT_FOLLOW_UP', 'GENERAL_REMINDER');

-- CreateEnum
CREATE TYPE "InternalCrmFollowUpStatus" AS ENUM ('PENDING', 'COMPLETED', 'POSTPONED', 'CANCELLED');

-- CreateTable
CREATE TABLE "InternalCrmFollowUp" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "propertyId" TEXT,
    "createdById" TEXT NOT NULL,
    "type" "InternalCrmFollowUpType" NOT NULL,
    "status" "InternalCrmFollowUpStatus" NOT NULL DEFAULT 'PENDING',
    "reason" TEXT NOT NULL,
    "result" TEXT,
    "dueAt" TIMESTAMP(3) NOT NULL,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InternalCrmFollowUp_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "InternalCrmFollowUp_clientId_dueAt_idx" ON "InternalCrmFollowUp"("clientId", "dueAt");

-- CreateIndex
CREATE INDEX "InternalCrmFollowUp_propertyId_dueAt_idx" ON "InternalCrmFollowUp"("propertyId", "dueAt");

-- CreateIndex
CREATE INDEX "InternalCrmFollowUp_status_dueAt_idx" ON "InternalCrmFollowUp"("status", "dueAt");

-- AddForeignKey
ALTER TABLE "InternalCrmFollowUp" ADD CONSTRAINT "InternalCrmFollowUp_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "InternalCrmClient"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InternalCrmFollowUp" ADD CONSTRAINT "InternalCrmFollowUp_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE SET NULL ON UPDATE CASCADE;
