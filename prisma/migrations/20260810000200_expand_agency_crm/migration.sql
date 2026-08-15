CREATE TYPE "TaskPriority" AS ENUM ('URGENT', 'HIGH', 'MEDIUM', 'LOW');
CREATE TYPE "TaskStatus" AS ENUM ('PENDING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');
CREATE TYPE "AttendanceStatus" AS ENUM ('IN_OFFICE', 'IN_FIELD', 'REMOTE', 'ABSENT', 'COMPLETED');

ALTER TABLE "AgencyContact"
ADD COLUMN "company" TEXT,
ADD COLUMN "role" TEXT,
ADD COLUMN "nationality" TEXT,
ADD COLUMN "language" TEXT,
ADD COLUMN "budgetMin" DECIMAL(14,2),
ADD COLUMN "budgetMax" DECIMAL(14,2),
ADD COLUMN "currency" "Currency",
ADD COLUMN "interest" TEXT,
ADD COLUMN "preferredCommunes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "relationshipStrength" TEXT,
ADD COLUMN "privateNotes" TEXT,
ADD COLUMN "externalId" TEXT;

CREATE INDEX "AgencyContact_agencyId_externalId_idx" ON "AgencyContact"("agencyId", "externalId");

ALTER TABLE "Lead" ADD COLUMN "contactId" TEXT;
CREATE INDEX "Lead_contactId_idx" ON "Lead"("contactId");
ALTER TABLE "Lead" ADD CONSTRAINT "Lead_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "AgencyContact"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Property" ADD COLUMN "ownerContactId" TEXT;
CREATE INDEX "Property_ownerContactId_idx" ON "Property"("ownerContactId");
ALTER TABLE "Property" ADD CONSTRAINT "Property_ownerContactId_fkey" FOREIGN KEY ("ownerContactId") REFERENCES "AgencyContact"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Appointment" ALTER COLUMN "clientId" DROP NOT NULL;
ALTER TABLE "Appointment"
ADD COLUMN "clientContactId" TEXT,
ADD COLUMN "feedback" TEXT,
ADD COLUMN "followUpAt" TIMESTAMP(3);
CREATE INDEX "Appointment_clientContactId_idx" ON "Appointment"("clientContactId");
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_clientContactId_fkey" FOREIGN KEY ("clientContactId") REFERENCES "AgencyContact"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Deal" ALTER COLUMN "leadId" DROP NOT NULL;
ALTER TABLE "Deal"
ADD COLUMN "contactId" TEXT,
ADD COLUMN "title" TEXT,
ADD COLUMN "transactionType" "TransactionType",
ADD COLUMN "depositPaid" DECIMAL(14,2),
ADD COLUMN "balanceDue" DECIMAL(14,2),
ADD COLUMN "expectedCloseAt" TIMESTAMP(3),
ADD COLUMN "priority" TEXT,
ADD COLUMN "notes" TEXT,
ADD COLUMN "commissionaire" TEXT;
CREATE INDEX "Deal_contactId_idx" ON "Deal"("contactId");
ALTER TABLE "Deal" ADD CONSTRAINT "Deal_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "AgencyContact"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "CommissionPayment" (
    "id" TEXT NOT NULL,
    "commissionId" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "currency" "Currency" NOT NULL DEFAULT 'USD',
    "method" TEXT NOT NULL,
    "reference" TEXT,
    "paidAt" TIMESTAMP(3),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CommissionPayment_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "CommissionPayment" ADD CONSTRAINT "CommissionPayment_commissionId_fkey" FOREIGN KEY ("commissionId") REFERENCES "Commission"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "Task" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "priority" "TaskPriority" NOT NULL DEFAULT 'MEDIUM',
    "status" "TaskStatus" NOT NULL DEFAULT 'PENDING',
    "dueAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "assignedAgentId" TEXT,
    "contactId" TEXT,
    "leadId" TEXT,
    "dealId" TEXT,
    "appointmentId" TEXT,
    "outcome" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Task_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Task_agencyId_status_dueAt_idx" ON "Task"("agencyId", "status", "dueAt");
CREATE INDEX "Task_assignedAgentId_idx" ON "Task"("assignedAgentId");
ALTER TABLE "Task" ADD CONSTRAINT "Task_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Task" ADD CONSTRAINT "Task_assignedAgentId_fkey" FOREIGN KEY ("assignedAgentId") REFERENCES "AgentProfile"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Task" ADD CONSTRAINT "Task_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "AgencyContact"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Task" ADD CONSTRAINT "Task_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Lead"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Task" ADD CONSTRAINT "Task_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "Deal"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Task" ADD CONSTRAINT "Task_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "Appointment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "Attendance" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "agentId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "clockIn" TIMESTAMP(3),
    "clockOut" TIMESTAMP(3),
    "status" "AttendanceStatus" NOT NULL DEFAULT 'IN_OFFICE',
    "leftOffice" BOOLEAN NOT NULL DEFAULT false,
    "destination" TEXT,
    "tasksDone" INTEGER NOT NULL DEFAULT 0,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Attendance_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Attendance_agentId_date_key" ON "Attendance"("agentId", "date");
CREATE INDEX "Attendance_agencyId_date_idx" ON "Attendance"("agencyId", "date");
ALTER TABLE "Attendance" ADD CONSTRAINT "Attendance_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Attendance" ADD CONSTRAINT "Attendance_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "AgentProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
