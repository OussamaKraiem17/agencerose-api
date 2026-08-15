ALTER TABLE "Property" ADD COLUMN "moderationAssigneeId" TEXT;

CREATE INDEX "Property_moderationAssigneeId_status_idx" ON "Property"("moderationAssigneeId", "status");

ALTER TABLE "Property"
ADD CONSTRAINT "Property_moderationAssigneeId_fkey"
FOREIGN KEY ("moderationAssigneeId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
