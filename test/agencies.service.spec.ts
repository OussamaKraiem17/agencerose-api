import { ForbiddenException, NotFoundException } from "@nestjs/common";
import { AgenciesService } from "../src/modules/agencies/agencies.service";

describe("AgenciesService", () => {
  let service: AgenciesService;
  let prisma: any;
  let invitationEmail: any;

  const agency = {
    id: "agency-1",
    name: "Agence Test Kinshasa",
    partnershipStatus: "ACCEPTED",
    verificationStatus: "VERIFIED",
    zones: ["Gombe"],
  };

  beforeEach(() => {
    prisma = {
      agentProfile: {
        findUnique: jest.fn(),
        count: jest.fn(),
      },
      agency: {
        update: jest.fn(),
        findMany: jest.fn(),
      },
      agencyMember: {
        findFirst: jest.fn(),
        findUnique: jest.fn(),
      },
      agencyInvitation: {
        create: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
      },
      user: { findUnique: jest.fn() },
      property: { count: jest.fn() },
      lead: { count: jest.fn() },
      subscription: { findUnique: jest.fn() },
    };
    invitationEmail = { sendInvitation: jest.fn() };
    service = new AgenciesService(prisma, invitationEmail);
  });

  it("returns the agency linked to the current agent profile", async () => {
    prisma.agentProfile.findUnique.mockResolvedValue({
      id: "agent-1",
      agencyId: agency.id,
      verificationStatus: "VERIFIED",
      agency,
    });

    await expect(service.findMine("user-1")).resolves.toEqual({
      ...agency,
      slug: "agence-test-kinshasa",
    });
  });

  it("rejects users who do not belong to an agency", async () => {
    prisma.agentProfile.findUnique.mockResolvedValue(null);
    await expect(service.findMine("user-1")).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it("returns subscription usage and member context", async () => {
    prisma.agentProfile.findUnique.mockResolvedValue({
      id: "agent-1",
      agencyId: agency.id,
      verificationStatus: "VERIFIED",
      agency,
    });
    prisma.user.findUnique.mockResolvedValue({
      id: "user-1",
      email: "agence.test@agencerose.cd",
      phone: null,
      firstName: "Agence",
      lastName: "Test Kinshasa",
    });
    prisma.agentProfile.count.mockResolvedValue(3);
    prisma.property.count.mockResolvedValue(14);
    prisma.lead.count.mockResolvedValue(28);
    prisma.subscription.findUnique.mockResolvedValue({
      id: "subscription-1",
      status: "ACTIVE",
      startDate: new Date("2026-08-01"),
      endDate: null,
      renewalDate: new Date("2026-09-01"),
      plan: {
        name: "Pro",
        quotaListings: 25,
        quotaUsers: 8,
        quotaLeadsMonth: 200,
      },
    });

    const result = await service.getContext("user-1");

    expect(result.member).toMatchObject({
      userId: "user-1",
      name: "Agence Test Kinshasa",
      role: "AGENT",
    });
    expect(result.quotas).toEqual({
      listings: { used: 14, limit: 25 },
      members: { used: 3, limit: 8 },
      monthlyLeads: { used: 28, limit: 200 },
    });
  });

  it("returns only accepted agencies from the public slug endpoint", async () => {
    prisma.agency.findMany.mockResolvedValue([
      { ...agency, _count: { properties: 4, agents: 2 } },
    ]);

    await expect(
      service.findPublicBySlug("agence-test-kinshasa"),
    ).resolves.toMatchObject({
      id: agency.id,
      slug: "agence-test-kinshasa",
    });
    expect(prisma.agency.findMany).toHaveBeenCalledWith({
      where: { partnershipStatus: "ACCEPTED", verificationStatus: "VERIFIED" },
      select: {
        id: true,
        name: true,
        address: true,
        description: true,
        logoUrl: true,
        publicPhone: true,
        publicEmail: true,
        websiteUrl: true,
        zones: true,
        verificationStatus: true,
        locations: { orderBy: { createdAt: "asc" } },
        _count: { select: { properties: true, agents: true } },
      },
    });
  });

  it("returns 404 for an unknown public agency", async () => {
    prisma.agency.findMany.mockResolvedValue([]);
    await expect(service.findPublicBySlug("unknown")).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it("creates an invitation and sends its email without exposing the token", async () => {
    prisma.agencyMember.findFirst.mockResolvedValue({
      id: "member-1",
      role: "ADMIN",
      agency,
    });
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.agencyInvitation.create.mockResolvedValue({
      id: "invitation-1",
      agencyId: agency.id,
      email: "agent@example.com",
      role: "AGENT",
      status: "PENDING",
      token: "secret-token",
      expiresAt: new Date("2026-08-17"),
      acceptedAt: null,
      createdAt: new Date("2026-08-10"),
    });

    const result = await service.inviteMember("admin-1", {
      email: "Agent@Example.com",
      role: "AGENT" as any,
    });

    expect(invitationEmail.sendInvitation).toHaveBeenCalledWith({
      email: "agent@example.com",
      agencyName: agency.name,
      role: "AGENT",
      token: "secret-token",
    });
    expect(result).not.toHaveProperty("token");
  });

  it("accepts an invitation and creates the agency access records", async () => {
    const invitation = {
      id: "invitation-1",
      agencyId: agency.id,
      email: "agent@example.com",
      role: "AGENT",
      status: "PENDING",
      token: "secret-token",
      expiresAt: new Date(Date.now() + 60_000),
      agency: { id: agency.id, name: agency.name },
    };
    const tx = {
      agencyMember: { create: jest.fn().mockResolvedValue({ id: "member-2" }) },
      agentProfile: { upsert: jest.fn() },
      userRoleAssignment: { upsert: jest.fn() },
      agencyInvitation: { update: jest.fn() },
    };
    prisma.agencyInvitation.findUnique.mockResolvedValue(invitation);
    prisma.user.findUnique.mockResolvedValue({
      id: "user-2",
      email: "agent@example.com",
    });
    prisma.agencyMember.findFirst.mockResolvedValue(null);
    prisma.$transaction = jest.fn((callback) => callback(tx));

    await service.acceptInvitation("user-2", "secret-token");

    expect(tx.agencyMember.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        agencyId: agency.id,
        userId: "user-2",
        role: "AGENT",
      }),
    });
    expect(tx.agentProfile.upsert).toHaveBeenCalled();
    expect(tx.userRoleAssignment.upsert).toHaveBeenCalled();
    expect(tx.agencyInvitation.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: "ACCEPTED" }),
      }),
    );
  });
});
