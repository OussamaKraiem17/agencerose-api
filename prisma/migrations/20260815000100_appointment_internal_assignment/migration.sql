ALTER TABLE "Appointment" ADD COLUMN "assignedInternalUserId" TEXT;

CREATE INDEX "Appointment_assignedInternalUserId_idx" ON "Appointment"("assignedInternalUserId");

ALTER TABLE "Appointment"
ADD CONSTRAINT "Appointment_assignedInternalUserId_fkey"
FOREIGN KEY ("assignedInternalUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
