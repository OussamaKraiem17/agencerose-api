CREATE TYPE "AgencyMemberRole" AS ENUM ('ADMIN', 'MANAGER', 'AGENT');
CREATE TYPE "AgencyMemberStatus" AS ENUM ('ACTIVE', 'SUSPENDED');
CREATE TYPE "AgencyInvitationStatus" AS ENUM ('PENDING', 'ACCEPTED', 'EXPIRED', 'REVOKED');

ALTER TABLE "Property" ADD COLUMN "scheduledPublicationAt" TIMESTAMP(3);

CREATE TABLE "AgencyMember" (
  "id" TEXT NOT NULL,
  "agencyId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "role" "AgencyMemberRole" NOT NULL DEFAULT 'AGENT',
  "status" "AgencyMemberStatus" NOT NULL DEFAULT 'ACTIVE',
  "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AgencyMember_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AgencyInvitation" (
  "id" TEXT NOT NULL,
  "agencyId" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "role" "AgencyMemberRole" NOT NULL DEFAULT 'AGENT',
  "status" "AgencyInvitationStatus" NOT NULL DEFAULT 'PENDING',
  "token" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "acceptedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AgencyInvitation_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AgencyMember_agencyId_userId_key" ON "AgencyMember"("agencyId", "userId");
CREATE INDEX "AgencyMember_agencyId_status_idx" ON "AgencyMember"("agencyId", "status");
CREATE UNIQUE INDEX "AgencyInvitation_token_key" ON "AgencyInvitation"("token");
CREATE INDEX "AgencyInvitation_agencyId_status_idx" ON "AgencyInvitation"("agencyId", "status");
CREATE INDEX "AgencyInvitation_email_idx" ON "AgencyInvitation"("email");

ALTER TABLE "AgencyMember" ADD CONSTRAINT "AgencyMember_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AgencyMember" ADD CONSTRAINT "AgencyMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AgencyInvitation" ADD CONSTRAINT "AgencyInvitation_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;
