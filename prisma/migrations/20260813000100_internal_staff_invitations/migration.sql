CREATE TYPE "InternalInvitationStatus" AS ENUM ('PENDING', 'ACCEPTED', 'EXPIRED', 'REVOKED');

CREATE TABLE "InternalInvitation" (
  "id" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "role" "InternalRole" NOT NULL,
  "status" "InternalInvitationStatus" NOT NULL DEFAULT 'PENDING',
  "token" TEXT NOT NULL,
  "invitedById" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "acceptedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "InternalInvitation_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "InternalInvitation_token_key" ON "InternalInvitation"("token");
CREATE INDEX "InternalInvitation_email_idx" ON "InternalInvitation"("email");
CREATE INDEX "InternalInvitation_status_idx" ON "InternalInvitation"("status");

ALTER TABLE "InternalInvitation"
ADD CONSTRAINT "InternalInvitation_invitedById_fkey"
FOREIGN KEY ("invitedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
