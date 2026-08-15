ALTER TABLE "InternalCrmClient" ADD COLUMN "archivedAt" TIMESTAMP(3);
CREATE INDEX "InternalCrmClient_archivedAt_idx" ON "InternalCrmClient"("archivedAt");
