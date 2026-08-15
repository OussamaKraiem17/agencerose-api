import { ConflictException } from "@nestjs/common";
import { CrmService } from "../src/modules/crm/crm.service";

describe("CrmService agency contacts", () => {
  let service: CrmService;
  let prisma: any;

  beforeEach(() => {
    prisma = {
      agencyMember: {
        findFirst: jest.fn().mockResolvedValue({
          agency: { id: "agency-1" },
        }),
      },
      agentProfile: { findUnique: jest.fn().mockResolvedValue(null) },
      agencyContact: {
        findFirst: jest.fn(),
        create: jest.fn(),
        findMany: jest.fn(),
        count: jest.fn(),
        deleteMany: jest.fn(),
      },
    };
    service = new CrmService(prisma, {} as any);
  });

  it("creates a normalized client contact for the current agency", async () => {
    prisma.agencyContact.findFirst.mockResolvedValue(null);
    prisma.agencyContact.create.mockResolvedValue({ id: "contact-1" });

    await service.createContact("user-1", {
      type: "CLIENT" as any,
      fullName: "  Sarah Mbala  ",
      email: "SARAH@EXAMPLE.COM",
      phone: " +243 900 000 000 ",
      notes: " Recherche une villa ",
    });

    expect(prisma.agencyContact.create).toHaveBeenCalledWith({
      data: {
        agencyId: "agency-1",
        type: "CLIENT",
        fullName: "Sarah Mbala",
        email: "sarah@example.com",
        phone: "+243 900 000 000",
        notes: "Recherche une villa",
      },
    });
  });

  it("rejects a duplicate email or phone inside the agency", async () => {
    prisma.agencyContact.findFirst.mockResolvedValue({ id: "contact-1" });

    await expect(
      service.createContact("user-1", {
        type: "OWNER" as any,
        fullName: "Owner Test",
        email: "owner@example.com",
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.agencyContact.create).not.toHaveBeenCalled();
  });

  it("scopes contact searches to the current agency", async () => {
    prisma.agencyContact.findMany.mockResolvedValue([]);
    prisma.agencyContact.count.mockResolvedValue(0);

    await service.listContacts("user-1", {
      type: "OWNER" as any,
      query: "Kalala",
      page: 1,
      limit: 50,
    });

    expect(prisma.agencyContact.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          agencyId: "agency-1",
          type: "OWNER",
        }),
      }),
    );
  });
});
