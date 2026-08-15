-- CreateEnum
CREATE TYPE "InternalCrmNoteType" AS ENUM ('NOTE', 'OUTBOUND_CALL', 'INBOUND_CALL', 'WHATSAPP', 'MEETING', 'VISIT', 'EMAIL');

-- CreateEnum
CREATE TYPE "InternalCrmNoteResult" AS ENUM ('ANSWERED', 'NO_ANSWER', 'CALL_BACK', 'INVALID_NUMBER', 'COMPLETED', 'OTHER');

-- CreateTable
CREATE TABLE "InternalCrmNote" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "propertyId" TEXT,
    "createdById" TEXT NOT NULL,
    "type" "InternalCrmNoteType" NOT NULL,
    "result" "InternalCrmNoteResult",
    "summary" TEXT NOT NULL,
    "nextAction" TEXT,
    "importantReminder" TEXT,
    "followUpAt" TIMESTAMP(3),
    "updatedStatus" TEXT,
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InternalCrmNote_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "InternalCrmNote_clientId_occurredAt_idx" ON "InternalCrmNote"("clientId", "occurredAt");

-- CreateIndex
CREATE INDEX "InternalCrmNote_propertyId_occurredAt_idx" ON "InternalCrmNote"("propertyId", "occurredAt");

-- CreateIndex
CREATE INDEX "InternalCrmNote_occurredAt_idx" ON "InternalCrmNote"("occurredAt");

-- AddForeignKey
ALTER TABLE "InternalCrmNote" ADD CONSTRAINT "InternalCrmNote_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "InternalCrmClient"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InternalCrmNote" ADD CONSTRAINT "InternalCrmNote_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE SET NULL ON UPDATE CASCADE;
