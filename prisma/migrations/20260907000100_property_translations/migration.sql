CREATE TABLE "PropertyTranslation" (
  "id" TEXT NOT NULL,
  "propertyId" TEXT NOT NULL,
  "language" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "description" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PropertyTranslation_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PropertyTranslation_propertyId_language_key" ON "PropertyTranslation"("propertyId", "language");
CREATE INDEX "PropertyTranslation_language_idx" ON "PropertyTranslation"("language");
ALTER TABLE "PropertyTranslation" ADD CONSTRAINT "PropertyTranslation_propertyId_fkey"
  FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE CASCADE ON UPDATE CASCADE;
