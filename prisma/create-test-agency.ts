import {
  PrismaClient,
  ExternalRole,
  PartnershipStatus,
  UserStatus,
  VerificationStatus,
} from "@prisma/client";
import * as argon2 from "argon2";

const prisma = new PrismaClient();

const credentials = {
  agencyName: "Agence Test Kinshasa",
  email: "agence.test@agencerose.cd",
  password: "AgenceTest2026!",
};

async function main() {
  const passwordHash = await argon2.hash(credentials.password);

  const result = await prisma.$transaction(async (tx) => {
    const user = await tx.user.upsert({
      where: { email: credentials.email },
      update: {
        firstName: "Agence",
        lastName: "Test Kinshasa",
        passwordHash,
        status: UserStatus.ACTIVE,
      },
      create: {
        email: credentials.email,
        firstName: "Agence",
        lastName: "Test Kinshasa",
        passwordHash,
        status: UserStatus.ACTIVE,
      },
    });

    const existingAgency = await tx.agency.findFirst({
      where: { name: credentials.agencyName },
    });
    const agency = existingAgency
      ? await tx.agency.update({
          where: { id: existingAgency.id },
          data: {
            verificationStatus: VerificationStatus.VERIFIED,
            partnershipStatus: PartnershipStatus.ACCEPTED,
          },
        })
      : await tx.agency.create({
          data: {
            name: credentials.agencyName,
            rccm: "TEST-RCCM-2026-001",
            address: "Gombe, Kinshasa",
            description: "Compte agence de test AgenceRose",
            zones: ["Gombe", "Ngaliema", "Limete"],
            verificationStatus: VerificationStatus.VERIFIED,
            partnershipStatus: PartnershipStatus.ACCEPTED,
          },
        });

    await tx.userRoleAssignment.upsert({
      where: { userId_role: { userId: user.id, role: ExternalRole.CLIENT } },
      update: {},
      create: { userId: user.id, role: ExternalRole.CLIENT },
    });
    await tx.userRoleAssignment.upsert({
      where: { userId_role: { userId: user.id, role: ExternalRole.AGENT } },
      update: {},
      create: { userId: user.id, role: ExternalRole.AGENT },
    });

    const agentProfile = await tx.agentProfile.upsert({
      where: { userId: user.id },
      update: {
        agencyId: agency.id,
        verificationStatus: VerificationStatus.VERIFIED,
        specialties: ["RESIDENTIAL", "COMMERCIAL"],
        languages: ["fr"],
      },
      create: {
        userId: user.id,
        agencyId: agency.id,
        verificationStatus: VerificationStatus.VERIFIED,
        specialties: ["RESIDENTIAL", "COMMERCIAL"],
        languages: ["fr"],
      },
    });

    return { user, agency, agentProfile };
  });

  console.log(
    JSON.stringify(
      {
        created: true,
        userId: result.user.id,
        agencyId: result.agency.id,
        agentProfileId: result.agentProfile.id,
        agencyName: credentials.agencyName,
        email: credentials.email,
        password: credentials.password,
      },
      null,
      2,
    ),
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
