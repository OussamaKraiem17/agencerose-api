import { NotFoundException } from "@nestjs/common";
import { CrmService } from "../src/modules/crm/crm.service";

describe("CrmService internal CRM access", () => {
  let service: CrmService;
  let prisma: any;

  beforeEach(() => {
    prisma = {
      internalCrmClient: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        findFirst: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
        deleteMany: jest.fn(),
      },
      property: {
        findUnique: jest.fn(),
        update: jest.fn(),
      },
      propertyStatusHistory: {
        create: jest.fn(),
      },
    };
    service = new CrmService(prisma, {} as any);
  });

  it("limits a regular member to clients they created", async () => {
    await service.listInternalClients(
      { userId: "staff-1", canViewAll: false },
      { page: 1, limit: 20 },
    );
    expect(prisma.internalCrmClient.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { archivedAt: null, createdById: "staff-1" },
      }),
    );
  });

  it("lets an admin list all internal CRM clients", async () => {
    await service.listInternalClients(
      { userId: "admin-1", canViewAll: true },
      { page: 1, limit: 20 },
    );
    expect(prisma.internalCrmClient.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { archivedAt: null },
      }),
    );
  });

  it("prevents a regular member from updating another member client", async () => {
    prisma.internalCrmClient.findFirst.mockResolvedValue(null);
    await expect(
      service.updateInternalClient(
        { userId: "staff-1", canViewAll: false },
        "client-2",
        { fullName: "Client modifié" },
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.internalCrmClient.findFirst).toHaveBeenCalledWith({
      where: { id: "client-2", archivedAt: null, createdById: "staff-1" },
    });
  });

  it("lets an authorized CRM member delete a visible property without assignment", async () => {
    prisma.property.findUnique.mockResolvedValue({
      id: "property-1",
      status: "PUBLISHED",
    });
    prisma.property.update.mockResolvedValue({
      id: "property-1",
      status: "ARCHIVED",
    });

    await expect(
      service.deleteInternalProperty(
        { userId: "staff-1", canViewAll: false },
        "property-1",
      ),
    ).resolves.toEqual({ deleted: true, id: "property-1" });

    expect(prisma.property.findUnique).toHaveBeenCalledWith({
      where: { id: "property-1" },
      select: { id: true, status: true },
    });
    expect(prisma.propertyStatusHistory.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        propertyId: "property-1",
        fromStatus: "PUBLISHED",
        toStatus: "ARCHIVED",
        changedById: "staff-1",
      }),
    });
  });
});
