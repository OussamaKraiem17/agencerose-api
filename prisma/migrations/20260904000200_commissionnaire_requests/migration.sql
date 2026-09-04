CREATE TABLE "Commissionnaire" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "organizationName" TEXT,
  "phone" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "city" TEXT NOT NULL,
  "zones" TEXT NOT NULL,
  "experience" TEXT NOT NULL,
  "website" TEXT,
  "motivation" TEXT NOT NULL,
  "termsAccepted" BOOLEAN NOT NULL DEFAULT false,
  "verificationStatus" "VerificationStatus" NOT NULL DEFAULT 'PENDING',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Commissionnaire_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Commissionnaire_userId_key" ON "Commissionnaire"("userId");

ALTER TABLE "Commissionnaire"
  ADD CONSTRAINT "Commissionnaire_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
