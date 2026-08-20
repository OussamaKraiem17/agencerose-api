import { ConflictException } from "@nestjs/common";
import { ExternalRole, UserStatus, VerificationStatus } from "@prisma/client";
import { UsersService } from "../src/modules/users/users.service";

describe("UsersService", () => {
  let service: UsersService;
  let prisma: any;

  beforeEach(() => {
    prisma = {
      user: {
        findUnique: jest.fn(),
        update: jest.fn(),
      },
      userRoleAssignment: {
        findUnique: jest.fn(),
        create: jest.fn(),
        upsert: jest.fn(),
      },
      ownerProfile: {
        create: jest.fn(),
      },
      property: {
        findFirst: jest.fn(),
      },
      agentProfile: {
        create: jest.fn(),
        update: jest.fn(),
      },
      promoter: {
        create: jest.fn(),
        update: jest.fn(),
      },
    };

    service = new UsersService(prisma);
  });

  it("updateProfile only updates allowed fields", async () => {
    prisma.user.findUnique.mockResolvedValue({ id: "u-1" });
    prisma.user.update.mockResolvedValue({
      id: "u-1",
      firstName: "Alice",
      lastName: "Dupont",
      preferredLanguage: "fr",
      preferredCurrency: "USD",
      consentMarketing: true,
      consentWhatsapp: false,
      passwordHash: "secret",
      emailVerificationCodeHash: "verification-secret",
      emailVerificationCodeExpiresAt: new Date(),
      emailVerificationCodeSentAt: new Date(),
      emailVerificationAttempts: 2,
      roles: [],
    });

    const result = await service.updateProfile("u-1", {
      firstName: "Alice",
      lastName: "Dupont",
      preferredLanguage: "fr",
      preferredCurrency: "USD",
      consentMarketing: true,
      consentWhatsapp: false,
      // @ts-expect-error testing ignored fields
      passwordHash: "malicious",
      status: UserStatus.ACTIVE,
    });

    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: "u-1" },
      data: {
        firstName: "Alice",
        lastName: "Dupont",
        preferredLanguage: "fr",
        preferredCurrency: "USD",
        consentMarketing: true,
        consentWhatsapp: false,
      },
      include: {
        roles: true,
        ownerProfile: {
          include: {
            properties: {
              where: { isVerified: true },
              select: { id: true },
              take: 1,
            },
          },
        },
      },
    });
    expect(result).not.toHaveProperty("passwordHash");
    expect(result).not.toHaveProperty("emailVerificationCodeHash");
    expect(result).not.toHaveProperty("emailVerificationCodeExpiresAt");
    expect(result).not.toHaveProperty("emailVerificationCodeSentAt");
    expect(result).not.toHaveProperty("emailVerificationAttempts");
  });

  it("createOwnerProfile creates the profile without granting OWNER before verification", async () => {
    prisma.user.findUnique.mockResolvedValue({ id: "u-1", ownerProfile: null });
    prisma.ownerProfile.create.mockResolvedValue({
      id: "owner-1",
      userId: "u-1",
      verificationStatus: VerificationStatus.PENDING,
    });

    const result = await service.createOwnerProfile("u-1");

    expect(prisma.ownerProfile.create).toHaveBeenCalledWith({
      data: { userId: "u-1" },
    });
    expect(prisma.userRoleAssignment.upsert).not.toHaveBeenCalled();
    expect(result.id).toBe("owner-1");
  });

  it("submitAgentRequest creates a pending profile without assigning AGENT", async () => {
    prisma.user.findUnique.mockResolvedValue({ id: "u-1", agentProfile: null });
    prisma.agentProfile.create.mockResolvedValue({
      id: "agent-1",
      userId: "u-1",
      verificationStatus: VerificationStatus.PENDING,
    });

    await service.submitAgentRequest("u-1", {
      specialties: ["RESIDENTIAL"],
      languages: ["fr"],
    });

    expect(prisma.agentProfile.create).toHaveBeenCalledWith({
      data: {
        userId: "u-1",
        specialties: ["RESIDENTIAL"],
        languages: ["fr"],
        verificationStatus: VerificationStatus.PENDING,
      },
    });
    expect(prisma.userRoleAssignment.create).not.toHaveBeenCalled();
  });

  it("submitPromoterRequest creates a pending promoter without assigning PROMOTER", async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: "u-1",
      promoterProfile: null,
    });
    prisma.promoter.create.mockResolvedValue({
      id: "promoter-1",
      userId: "u-1",
      companyName: "Rose Developments",
      verificationStatus: VerificationStatus.PENDING,
    });

    const result = await service.submitPromoterRequest(
      "u-1",
      "Rose Developments",
    );

    expect(prisma.promoter.create).toHaveBeenCalledWith({
      data: {
        userId: "u-1",
        companyName: "Rose Developments",
        verificationStatus: VerificationStatus.PENDING,
      },
    });
    expect(prisma.userRoleAssignment.create).not.toHaveBeenCalled();
    expect(result.verificationStatus).toBe(VerificationStatus.PENDING);
  });

  it("assignRole rejects duplicate role", async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: "u-1",
      ownerProfile: null,
      agentProfile: null,
      promoterProfile: null,
    });
    prisma.userRoleAssignment.findUnique.mockResolvedValue({
      id: "r-1",
      userId: "u-1",
      role: ExternalRole.CLIENT,
    });

    await expect(
      service.assignRole("u-1", ExternalRole.CLIENT),
    ).rejects.toThrow(ConflictException);
  });

  it("assignRole verifies an agent request before returning the user", async () => {
    prisma.user.findUnique
      .mockResolvedValueOnce({
        id: "u-1",
        ownerProfile: null,
        agentProfile: {
          id: "agent-1",
          verificationStatus: VerificationStatus.PENDING,
        },
        promoterProfile: null,
      })
      .mockResolvedValueOnce({
        id: "u-1",
        roles: [{ role: ExternalRole.CLIENT }, { role: ExternalRole.AGENT }],
      });
    prisma.userRoleAssignment.findUnique.mockResolvedValue(null);

    const result = await service.assignRole("u-1", ExternalRole.AGENT);

    expect(prisma.agentProfile.update).toHaveBeenCalledWith({
      where: { userId: "u-1" },
      data: { verificationStatus: VerificationStatus.VERIFIED },
    });
    expect(result.roles).toEqual([ExternalRole.CLIENT, ExternalRole.AGENT]);
  });

  it("softDelete anonymizes email and phone", async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: "u-1",
      email: "alice@example.com",
      phone: "+123456789",
    });
    const deletedAt = new Date();
    prisma.user.update.mockResolvedValue({
      id: "u-1",
      email: `deleted-u-1@deleted.local`,
      phone: `0000000000-u-1`,
      deletedAt,
      status: UserStatus.DELETED,
      roles: [],
    });

    const result = await service.softDelete("u-1");

    expect(result.status).toBe(UserStatus.DELETED);
    expect(result.deletedAt).toBe(deletedAt);
    expect(result.email).toContain("deleted-u-1@deleted.local");
    expect(result.phone).toContain("0000000000-u-1");
  });
});
