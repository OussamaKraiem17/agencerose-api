import { CrmService } from "../src/modules/crm/crm.service";

describe("CrmService internal follow-ups", () => {
  let service: CrmService;
  let prisma: any;

  beforeEach(() => {
    prisma = {
      internalCrmClient: {
        findFirst: jest.fn().mockResolvedValue({ id: "client-1" }),
      },
      property: {
        findUnique: jest.fn().mockResolvedValue({ id: "property-1" }),
      },
      internalCrmFollowUp: {
        create: jest.fn(),
        findMany: jest.fn(),
        count: jest.fn(),
        findFirst: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
        deleteMany: jest.fn(),
      },
    };
    service = new CrmService(prisma, {} as any);
  });

  it("persists a planned follow-up linked to a client and property", async () => {
    prisma.internalCrmFollowUp.create.mockResolvedValue({ id: "follow-1" });
    await service.createInternalFollowUp(
      { userId: "staff-1", canViewAll: true },
      {
        clientId: "client-1",
        propertyId: "property-1",
        type: "VISIT" as any,
        reason: "  Confirmer la visite  ",
        dueAt: "2026-08-15T09:00:00.000Z",
      },
    );
    expect(prisma.internalCrmFollowUp.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          clientId: "client-1",
          propertyId: "property-1",
          createdById: "staff-1",
          type: "VISIT",
          status: "PENDING",
          reason: "Confirmer la visite",
          dueAt: new Date("2026-08-15T09:00:00.000Z"),
          completedAt: null,
        }),
      }),
    );
  });

  it("sets completedAt when a follow-up is marked completed", async () => {
    prisma.internalCrmFollowUp.findFirst.mockResolvedValue({
      id: "follow-1",
      clientId: "client-1",
      propertyId: null,
      completedAt: null,
    });
    prisma.internalCrmFollowUp.update.mockResolvedValue({
      id: "follow-1",
      status: "COMPLETED",
    });
    await service.updateInternalFollowUp(
      { userId: "staff-1", canViewAll: false },
      "follow-1",
      { status: "COMPLETED" as any },
    );
    expect(prisma.internalCrmFollowUp.findFirst).toHaveBeenCalledWith({
      where: {
        id: "follow-1",
        client: { archivedAt: null, createdById: "staff-1" },
      },
    });
    expect(prisma.internalCrmFollowUp.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: "COMPLETED",
          completedAt: expect.any(Date),
        }),
      }),
    );
  });

  it("lists pending follow-ups by due date", async () => {
    prisma.internalCrmFollowUp.findMany.mockResolvedValue([]);
    prisma.internalCrmFollowUp.count.mockResolvedValue(0);
    await service.listInternalFollowUps(
      { userId: "staff-1", canViewAll: false },
      { status: "PENDING" as any, page: 1, limit: 20 },
    );
    expect(prisma.internalCrmFollowUp.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: "PENDING",
          client: { archivedAt: null, createdById: "staff-1" },
        }),
        orderBy: [{ status: "asc" }, { dueAt: "asc" }],
        skip: 0,
        take: 20,
      }),
    );
  });
});
