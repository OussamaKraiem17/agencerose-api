CREATE TYPE "EstimationRequestStatus" AS ENUM ('NEW', 'IN_REVIEW', 'CONTACTED', 'COMPLETED', 'ARCHIVED');

CREATE TABLE "EstimationRequest" (
  "id" TEXT NOT NULL,
  "userId" TEXT,
  "fullName" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "phone" TEXT NOT NULL,
  "details" JSONB NOT NULL,
  "status" "EstimationRequestStatus" NOT NULL DEFAULT 'NEW',
  "assignedToId" TEXT,
  "adminNotes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "EstimationRequest_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "EstimationRequest_status_createdAt_idx" ON "EstimationRequest"("status", "createdAt");
CREATE INDEX "EstimationRequest_assignedToId_status_idx" ON "EstimationRequest"("assignedToId", "status");
CREATE INDEX "EstimationRequest_email_idx" ON "EstimationRequest"("email");

ALTER TABLE "EstimationRequest" ADD CONSTRAINT "EstimationRequest_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "EstimationRequest" ADD CONSTRAINT "EstimationRequest_assignedToId_fkey"
  FOREIGN KEY ("assignedToId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
