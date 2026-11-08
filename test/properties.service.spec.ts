import { BadRequestException, ForbiddenException } from "@nestjs/common";
import {
  AddressVisibility,
  MarketingChannel,
  PropertyStatus,
  SubmissionPartnerRole,
} from "@prisma/client";
import { readFileSync } from "fs";
import { join } from "path";
import { PropertiesService } from "../src/modules/properties/properties.service";

describe("PropertiesService", () => {
  let service: PropertiesService;
  let prisma: any;

  const accessRelations = (
    ownerUserId?: string,
    agentUserId?: string,
    agencyUserIds: string[] = [],
  ) => ({
    owner: ownerUserId ? { userId: ownerUserId } : null,
    agent: agentUserId ? { userId: agentUserId } : null,
    agency: agencyUserIds.length
      ? { agents: agencyUserIds.map((userId) => ({ userId })) }
      : null,
  });

  beforeEach(() => {
    process.env.MAPBOX_ACCESS_TOKEN = "test-mapbox-token";
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        features: [{ center: [2.3522, 48.8566], place_type: ["address"] }],
      }),
    }) as any;

    prisma = {
      property: {
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        findMany: jest.fn(),
        count: jest.fn(),
        delete: jest.fn(),
      },
      propertyPriceHistory: {
        create: jest.fn(),
      },
      propertyStatusHistory: {
        create: jest.fn(),
      },
      propertySubmissionAuthorization: {
        findUnique: jest.fn(),
        upsert: jest.fn(),
      },
      user: {
        findUnique: jest.fn(),
        update: jest.fn(),
      },
      userRoleAssignment: {
        upsert: jest.fn(),
      },
      ownerProfile: {
        upsert: jest.fn(),
        update: jest.fn(),
      },
      agentProfile: {
        upsert: jest.fn(),
      },
    };
    prisma.$transaction = jest.fn(
      async (input: ((tx: any) => unknown) | Promise<unknown>[]) =>
        Array.isArray(input) ? Promise.all(input) : input(prisma),
    );

    service = new PropertiesService(prisma);
  });

  it("lists every property owned or managed by the current user", async () => {
    const listings = [
      { id: "property-1", status: PropertyStatus.PUBLISHED },
      { id: "property-2", status: PropertyStatus.CORRECTION_REQUESTED },
    ];
    prisma.property.findMany.mockResolvedValue(listings);

    const result = await service.findListingsForUser("user-1");

    expect(prisma.property.findMany).toHaveBeenCalledWith({
      where: {
        OR: [
          { owner: { userId: "user-1" } },
          { agent: { userId: "user-1" } },
          { agency: { agents: { some: { userId: "user-1" } } } },
        ],
      },
      include: {
        media: { orderBy: { order: "asc" } },
        documents: { orderBy: { uploadedAt: "asc" } },
        statusHistory: { orderBy: { changedAt: "desc" }, take: 10 },
      },
      orderBy: { updatedAt: "desc" },
    });
    expect(result).toEqual(listings);
  });

  it("create generates a unique reference and always sets status to DRAFT", async () => {
    prisma.property.findUnique.mockResolvedValue(null);
    prisma.user.findUnique.mockResolvedValue({
      id: "user-1",
      roles: [{ role: "OWNER" }],
      ownerProfile: { id: "owner-profile-1", userId: "user-1" },
      agentProfile: null,
    });
    prisma.property.create.mockResolvedValue({
      id: "prop-1",
      reference: "AR-2026-123456",
      status: PropertyStatus.DRAFT,
    });

    const result = await service.create("user-1", {
      title: "Nice apartment",
      type: "APARTMENT",
      transactionType: "SALE",
      price: 123456,
      currency: "USD",
      status: PropertyStatus.PUBLISHED,
    });

    expect(prisma.property.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        ownerId: "owner-profile-1",
        agentId: undefined,
        agencyId: undefined,
        status: PropertyStatus.DRAFT,
        title: "Nice apartment",
        reference: expect.stringMatching(/^AR-\d{4}-\d{6}$/),
      }),
    });
    expect(result.status).toBe(PropertyStatus.DRAFT);
  });

  it("create provisions a missing owner profile before storing its profile id", async () => {
    prisma.property.findUnique.mockResolvedValue(null);
    prisma.user.findUnique.mockResolvedValue({
      id: "user-2",
      roles: [{ role: "OWNER" }],
      ownerProfile: null,
      agentProfile: null,
    });
    prisma.ownerProfile.upsert.mockResolvedValue({
      id: "owner-profile-2",
      userId: "user-2",
    });
    prisma.property.create.mockResolvedValue({
      id: "prop-2",
      status: PropertyStatus.DRAFT,
    });

    await service.create("user-2", {
      title: "House",
      type: "HOUSE",
      transactionType: "SALE",
      price: 200000,
    });

    expect(prisma.ownerProfile.upsert).toHaveBeenCalledWith({
      where: { userId: "user-2" },
      update: {},
      create: { userId: "user-2" },
    });
    expect(prisma.property.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ ownerId: "owner-profile-2" }),
    });
  });

  it("automatically verifies properties created by a verified partner agency", async () => {
    prisma.property.findUnique.mockResolvedValue(null);
    prisma.user.findUnique.mockResolvedValue({
      id: "agency-user",
      roles: [{ role: "AGENT" }],
      ownerProfile: null,
      agentProfile: {
        id: "agent-profile",
        userId: "agency-user",
        agencyId: "agency-1",
        agency: {
          verificationStatus: "VERIFIED",
          partnershipStatus: "ACCEPTED",
        },
      },
    });
    prisma.property.create.mockImplementation(async ({ data }: any) => ({
      id: "agency-property",
      latitude: 1,
      longitude: 1,
      ...data,
    }));

    const result = await service.create("agency-user", {
      title: "Verified agency property",
      type: "HOUSE",
      transactionType: "SALE",
      price: 150000,
    });

    expect(prisma.property.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        agencyId: "agency-1",
        agentId: "agent-profile",
        status: PropertyStatus.DRAFT,
        isVerified: true,
        verifiedAt: expect.any(Date),
      }),
    });
    expect(result.isVerified).toBe(true);
  });

  it("sends a verified agency property to the admin moderation queue", async () => {
    prisma.property.findUnique.mockResolvedValue({
      id: "agency-property",
      title: "Villa familiale a Gombe",
      description: "Une description suffisamment detaillee du bien immobilier.",
      price: 150000,
      city: "Kinshasa",
      commune: "Gombe",
      neighborhood: "Golf",
      surfaceArea: 240,
      status: PropertyStatus.DRAFT,
      isVerified: true,
      verifiedAt: new Date("2026-08-07T10:00:00Z"),
      owner: null,
      agent: { userId: "agency-user" },
      agency: {
        verificationStatus: "VERIFIED",
        partnershipStatus: "ACCEPTED",
        agents: [{ userId: "agency-user" }],
      },
      media: [
        { id: "media-1", type: "PHOTO", url: "https://example.com/photo.jpg" },
      ],
      submissionAuthorization: { declarationAccepted: true },
    });
    prisma.property.update.mockResolvedValue({
      id: "agency-property",
      status: PropertyStatus.PENDING_VERIFICATION,
      isVerified: false,
    });

    const result = await service.submitForVerification(
      "agency-property",
      "agency-user",
    );

    expect(prisma.property.update).toHaveBeenCalledWith({
      where: { id: "agency-property" },
      data: {
        status: PropertyStatus.PENDING_VERIFICATION,
        isVerified: false,
        verifiedAt: null,
        publishedAt: null,
      },
    });
    expect(prisma.propertyStatusHistory.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        fromStatus: PropertyStatus.DRAFT,
        toStatus: PropertyStatus.PENDING_VERIFICATION,
      }),
    });
    expect(result.status).toBe(PropertyStatus.PENDING_VERIFICATION);
  });

  it("rejects submission when no accepted marketing authorization exists", async () => {
    prisma.property.findUnique.mockResolvedValue({
      id: "unauthorized-property",
      title: "Villa familiale a Gombe",
      description: "Une description suffisamment detaillee du bien immobilier.",
      price: 150000,
      city: "Kinshasa",
      commune: "Gombe",
      neighborhood: "Golf",
      surfaceArea: 240,
      status: PropertyStatus.DRAFT,
      owner: { userId: "owner-user" },
      agent: null,
      agency: null,
      media: [
        { id: "media-1", type: "PHOTO", url: "https://example.com/photo.jpg" },
      ],
      submissionAuthorization: null,
    });

    await expect(
      service.submitForVerification("unauthorized-property", "owner-user"),
    ).rejects.toThrow("Une autorisation de commercialisation acceptee");
    expect(prisma.property.update).not.toHaveBeenCalled();
  });

  it("persists the submitter's marketing authorization and address consent", async () => {
    prisma.property.findUnique.mockResolvedValue({
      id: "authorized-property",
      status: PropertyStatus.DRAFT,
      owner: { userId: "owner-user" },
      agent: null,
      agency: null,
    });
    prisma.propertySubmissionAuthorization.upsert.mockResolvedValue({
      propertyId: "authorized-property",
      declarationAccepted: true as const,
    });

    const dto = {
      fullName: "Partenaire Agence Rose",
      agencyName: "Agence Rose",
      phone: "+243 900 000 000",
      email: "partner@example.com",
      role: SubmissionPartnerRole.REALTOR,
      marketingChannels: [MarketingChannel.WEBSITE],
      publicBuildingNameAllowed: true,
      addressVisibility: AddressVisibility.FULL_ADDRESS,
      declarationAccepted: true as const,
    };

    await service.saveSubmissionAuthorization(
      "authorized-property",
      "owner-user",
      dto,
    );

    expect(prisma.propertySubmissionAuthorization.upsert).toHaveBeenCalledWith({
      where: { propertyId: "authorized-property" },
      create: expect.objectContaining({
        propertyId: "authorized-property",
        submittedById: "owner-user",
        ...dto,
        declarationVersion: "2026-10-19",
        acceptedAt: expect.any(Date),
      }),
      update: expect.objectContaining({
        submittedById: "owner-user",
        ...dto,
        declarationVersion: "2026-10-19",
        acceptedAt: expect.any(Date),
      }),
    });
    expect(prisma.property.update).toHaveBeenCalledWith({
      where: { id: "authorized-property" },
      data: { exactLocationConsent: true },
    });
  });

  it("rejects an incomplete draft before verification", async () => {
    prisma.property.findUnique.mockResolvedValue({
      id: "incomplete-property",
      title: "Brouillon immobilier",
      description: null,
      price: 1,
      city: null,
      commune: null,
      neighborhood: null,
      surfaceArea: null,
      status: PropertyStatus.DRAFT,
      media: [],
      ...accessRelations("owner-user"),
    });

    await expect(
      service.submitForVerification("incomplete-property", "owner-user"),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.property.update).not.toHaveBeenCalled();
    expect(prisma.propertyStatusHistory.create).not.toHaveBeenCalled();
  });

  it("redacts precise address fields from public search results without consent", async () => {
    prisma.property.findMany.mockResolvedValue([
      {
        id: "private-address",
        status: PropertyStatus.PUBLISHED,
        exactLocationConsent: false,
        avenue: "10 Avenue des Orangers",
        landmark: "Portail rouge",
        latitude: -4.321,
        longitude: 15.312,
      },
    ]);
    prisma.property.count.mockResolvedValue(1);

    const result = await service.searchPublic({ page: 1, limit: 20 });

    expect(result.items[0]).toEqual(
      expect.objectContaining({
        avenue: null,
        landmark: null,
        latitude: null,
        longitude: null,
      }),
    );
  });

  it("applies public address and building-name choices without exposing authorization data", async () => {
    prisma.property.findMany.mockResolvedValue([
      {
        id: "confidential-property",
        status: PropertyStatus.PUBLISHED,
        buildingName: "Résidence Rose",
        city: "Kinshasa",
        commune: "Gombe",
        neighborhood: "Golf",
        avenue: "Avenue des Orangers",
        landmark: "Portail rouge",
        latitude: -4.321,
        longitude: 15.312,
        submissionAuthorization: {
          fullName: "Partenaire privé",
          email: "partner@example.com",
          declarationAccepted: true,
          addressVisibility: "CONFIDENTIAL",
          publicBuildingNameAllowed: false,
        },
      },
      {
        id: "neighborhood-property",
        status: PropertyStatus.PUBLISHED,
        buildingName: "Résidence publique",
        commune: "Gombe",
        neighborhood: "Golf",
        avenue: "Avenue des Orangers",
        latitude: -4.321,
        longitude: 15.312,
        submissionAuthorization: {
          fullName: "Partenaire privé",
          email: "partner@example.com",
          declarationAccepted: true,
          addressVisibility: "NEIGHBORHOOD_ONLY",
          publicBuildingNameAllowed: true,
        },
      },
    ]);
    prisma.property.count.mockResolvedValue(2);

    const result = await service.searchPublic({ page: 1, limit: 20 });

    expect(result.items[0]).toEqual(
      expect.objectContaining({
        buildingName: null,
        commune: null,
        neighborhood: null,
        avenue: null,
        landmark: null,
        latitude: null,
        longitude: null,
      }),
    );
    expect(result.items[0]).not.toHaveProperty("submissionAuthorization");
    expect(result.items[0]).not.toHaveProperty("email");
    expect(result.items[1]).toEqual(
      expect.objectContaining({
        buildingName: "Résidence publique",
        commune: "Gombe",
        neighborhood: "Golf",
        avenue: null,
        latitude: null,
        longitude: null,
      }),
    );
  });

  it("changeStatus accepts valid transition DRAFT -> PENDING_DOCUMENTS and writes history", async () => {
    prisma.property.findUnique.mockResolvedValue({
      id: "prop-1",
      status: PropertyStatus.DRAFT,
    });
    prisma.property.update.mockResolvedValue({
      id: "prop-1",
      status: PropertyStatus.PENDING_DOCUMENTS,
    });

    const result = await service.changeStatus("prop-1", "actor-1", {
      status: PropertyStatus.PENDING_DOCUMENTS,
      reason: "Documents provided",
    });

    expect(prisma.property.update).toHaveBeenCalledWith({
      where: { id: "prop-1" },
      data: { status: PropertyStatus.PENDING_DOCUMENTS },
    });
    expect(prisma.propertyStatusHistory.create).toHaveBeenCalledWith({
      data: {
        propertyId: "prop-1",
        fromStatus: PropertyStatus.DRAFT,
        toStatus: PropertyStatus.PENDING_DOCUMENTS,
        reason: "Documents provided",
        changedById: "actor-1",
      },
    });
    expect(result.status).toBe(PropertyStatus.PENDING_DOCUMENTS);
  });

  it("changeStatus accepts valid transition APPROVED -> PUBLISHED", async () => {
    prisma.property.findUnique.mockResolvedValue({
      id: "prop-2",
      status: PropertyStatus.APPROVED,
    });
    prisma.property.update.mockResolvedValue({
      id: "prop-2",
      status: PropertyStatus.PUBLISHED,
    });

    await service.changeStatus("prop-2", "actor-2", {
      status: PropertyStatus.PUBLISHED,
      reason: "Ready for publication",
    });

    expect(prisma.property.update).toHaveBeenCalledWith({
      where: { id: "prop-2" },
      data: {
        status: PropertyStatus.PUBLISHED,
        isVerified: true,
        publishedAt: expect.any(Date),
      },
    });
    expect(prisma.propertyStatusHistory.create).toHaveBeenCalledTimes(1);
  });

  it("changeStatus accepts valid transition PUBLISHED -> OPTIONED", async () => {
    prisma.property.findUnique.mockResolvedValue({
      id: "prop-3",
      status: PropertyStatus.PUBLISHED,
    });
    prisma.property.update.mockResolvedValue({
      id: "prop-3",
      status: PropertyStatus.OPTIONED,
    });

    await service.changeStatus("prop-3", "actor-3", {
      status: PropertyStatus.OPTIONED,
      reason: "Option taken",
    });

    expect(prisma.property.update).toHaveBeenCalledWith({
      where: { id: "prop-3" },
      data: { status: PropertyStatus.OPTIONED },
    });
    expect(prisma.propertyStatusHistory.create).toHaveBeenCalledTimes(1);
  });

  it("changeStatus accepts valid transition OPTIONED -> SOLD_RENTED", async () => {
    prisma.property.findUnique.mockResolvedValue({
      id: "prop-4",
      status: PropertyStatus.OPTIONED,
    });
    prisma.property.update.mockResolvedValue({
      id: "prop-4",
      status: PropertyStatus.SOLD_RENTED,
    });

    await service.changeStatus("prop-4", "actor-4", {
      status: PropertyStatus.SOLD_RENTED,
      reason: "Sale completed",
    });

    expect(prisma.property.update).toHaveBeenCalledWith({
      where: { id: "prop-4" },
      data: { status: PropertyStatus.SOLD_RENTED },
    });
    expect(prisma.propertyStatusHistory.create).toHaveBeenCalledTimes(1);
  });

  it("changeStatus rejects invalid transition DRAFT -> SOLD_RENTED with explicit error", async () => {
    prisma.property.findUnique.mockResolvedValue({
      id: "prop-5",
      status: PropertyStatus.DRAFT,
    });

    await expect(
      service.changeStatus("prop-5", "actor-5", {
        status: PropertyStatus.SOLD_RENTED,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it("update price writes PropertyPriceHistory and revalidates APPROVED property when address changes", async () => {
    prisma.property.findUnique.mockResolvedValue({
      id: "prop-6",
      ownerId: "owner-6",
      ...accessRelations("owner-6"),
      status: PropertyStatus.APPROVED,
      price: 1000,
      currency: "USD",
      city: "Paris",
      province: "Ile-de-France",
      commune: "15",
      neighborhood: "Village",
      avenue: "Rue A",
      landmark: "Near park",
      latitude: 48.8566,
      longitude: 2.3522,
      exactLocationConsent: false,
    });
    prisma.property.update.mockResolvedValue({
      id: "prop-6",
      status: PropertyStatus.UNDER_REVIEW,
      price: 1200,
      city: "Lyon",
    });

    const result = await service.update("prop-6", "owner-6", {
      price: 1200,
      city: "Lyon",
    });

    expect(prisma.property.update).toHaveBeenCalledWith({
      where: { id: "prop-6" },
      data: expect.objectContaining({
        price: 1200,
        city: "Lyon",
        status: PropertyStatus.UNDER_REVIEW,
      }),
    });
    expect(prisma.propertyPriceHistory.create).toHaveBeenCalledWith({
      data: {
        propertyId: "prop-6",
        price: 1200,
        currency: "USD",
        changedById: "owner-6",
      },
    });
    expect(prisma.propertyStatusHistory.create).toHaveBeenCalledWith({
      data: {
        propertyId: "prop-6",
        fromStatus: PropertyStatus.APPROVED,
        toStatus: PropertyStatus.UNDER_REVIEW,
        reason: "Revalidation after price or address change",
        changedById: "owner-6",
      },
    });
    expect(result.status).toBe(PropertyStatus.UNDER_REVIEW);
  });

  it("keeps a published property published when it is updated from the CRM", async () => {
    prisma.property.findUnique.mockResolvedValue({
      id: "prop-crm",
      ...accessRelations(),
      status: PropertyStatus.PUBLISHED,
      price: 1000,
      currency: "USD",
      city: "Kinshasa",
      latitude: 1,
      longitude: 1,
    });
    prisma.property.update.mockResolvedValue({
      id: "prop-crm",
      status: PropertyStatus.PUBLISHED,
      price: 1200,
      city: "Goma",
    });

    await service.updateForCrm("prop-crm", "crm-user", {
      price: 1200,
      city: "Goma",
    });

    expect(prisma.property.update).toHaveBeenCalledWith({
      where: { id: "prop-crm" },
      data: { price: 1200, city: "Goma" },
    });
    expect(prisma.propertyPriceHistory.create).toHaveBeenCalledWith({
      data: {
        propertyId: "prop-crm",
        price: 1200,
        currency: "USD",
        changedById: "crm-user",
      },
    });
    expect(prisma.propertyStatusHistory.create).not.toHaveBeenCalled();
  });

  it("searchPublic filters only PUBLISHED properties even when other status filters are passed", async () => {
    prisma.property.findMany.mockResolvedValue([
      { id: "prop-10", status: PropertyStatus.PUBLISHED },
    ]);
    prisma.property.count.mockResolvedValue(1);

    const result = await service.searchPublic({
      commune: "Gombe",
      minPrice: 50000,
      maxPrice: 200000,
      status: PropertyStatus.DRAFT,
      page: 2,
      limit: 10,
    });

    expect(prisma.property.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: PropertyStatus.PUBLISHED,
          AND: expect.arrayContaining([
            expect.objectContaining({
              commune: { contains: "Gombe", mode: "insensitive" },
            }),
            expect.objectContaining({ OR: [
              { priceType: "FIXED", price: { gte: 50000, lte: 200000 } },
              { priceType: "RANGE", priceMin: { lte: 200000 }, priceMax: { gte: 50000 } },
            ] }),
          ]),
        }),
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        skip: 10,
        take: 10,
      }),
    );
    const publicWhere = prisma.property.findMany.mock.calls[0][0].where;
    expect(publicWhere.AND).not.toContainEqual({
      status: PropertyStatus.DRAFT,
    });

    expect(result.items).toEqual([
      { id: "prop-10", status: PropertyStatus.PUBLISHED },
    ]);
    expect(result.total).toBe(1);
    expect(result.page).toBe(2);
    expect(result.limit).toBe(10);
  });

  it("searchPublic filters correctly by price range and commune", async () => {
    prisma.property.findMany.mockResolvedValue([
      { id: "prop-11", status: PropertyStatus.PUBLISHED },
    ]);
    prisma.property.count.mockResolvedValue(1);

    await service.searchPublic({
      commune: "Gombe",
      minPrice: 100000,
      maxPrice: 150000,
      page: 1,
      limit: 5,
    });

    expect(prisma.property.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: PropertyStatus.PUBLISHED,
          AND: expect.arrayContaining([
            expect.objectContaining({
              commune: { contains: "Gombe", mode: "insensitive" },
            }),
            expect.objectContaining({ OR: [
              { priceType: "FIXED", price: { gte: 100000, lte: 150000 } },
              { priceType: "RANGE", priceMin: { lte: 150000 }, priceMax: { gte: 100000 } },
            ] }),
          ]),
        }),
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        skip: 0,
        take: 5,
      }),
    );
  });

  it("update skips geocoding when the address did not change", async () => {
    const fetchSpy = jest.fn();
    global.fetch = fetchSpy as any;

    prisma.property.findUnique.mockResolvedValue({
      id: "prop-12",
      ownerId: "owner-12",
      ...accessRelations("owner-12"),
      status: PropertyStatus.DRAFT,
      price: 1000,
      currency: "USD",
      province: "Kinshasa",
      city: "Kinshasa",
      commune: "Gombe",
      neighborhood: "Société",
      avenue: "Avenue du 30 Juin",
      landmark: "Prés de la mairie",
      latitude: null,
      longitude: null,
      exactLocationConsent: false,
    });
    prisma.property.update.mockResolvedValue({
      id: "prop-12",
      ownerId: "owner-12",
      status: PropertyStatus.DRAFT,
      price: 1500,
      currency: "USD",
      latitude: null,
      longitude: null,
    });

    await service.update("prop-12", "owner-12", {
      price: 1500,
      province: "Kinshasa",
      city: "Kinshasa",
      commune: "Gombe",
      neighborhood: "Société",
      avenue: "Avenue du 30 Juin",
      landmark: "Prés de la mairie",
    });

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("update never overwrites manually supplied coordinates", async () => {
    const fetchSpy = jest.fn();
    global.fetch = fetchSpy as any;

    prisma.property.findUnique.mockResolvedValue({
      id: "prop-13",
      ownerId: "owner-13",
      ...accessRelations("owner-13"),
      status: PropertyStatus.DRAFT,
      price: 1000,
      currency: "USD",
      province: "Kinshasa",
      city: "Kinshasa",
      commune: "Gombe",
      neighborhood: "Société",
      avenue: "Avenue du 30 Juin",
      landmark: "Prés de la mairie",
      latitude: null,
      longitude: null,
      exactLocationConsent: false,
    });
    prisma.property.update.mockResolvedValue({
      id: "prop-13",
      ownerId: "owner-13",
      status: PropertyStatus.DRAFT,
      price: 1500,
      currency: "USD",
      latitude: -4.321,
      longitude: 15.312,
    });

    const result = await service.update("prop-13", "owner-13", {
      price: 1500,
      latitude: -4.321,
      longitude: 15.312,
    });

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(prisma.property.update).toHaveBeenCalledWith({
      where: { id: "prop-13" },
      data: expect.objectContaining({
        price: 1500,
        latitude: -4.321,
        longitude: 15.312,
      }),
    });
    expect(result.latitude).toBe(-4.321);
    expect(result.longitude).toBe(15.312);
  });

  it("grants OWNER only when an owned property becomes verified", async () => {
    prisma.property.findUnique.mockResolvedValue({
      id: "prop-verified",
      status: PropertyStatus.UNDER_REVIEW,
      ...accessRelations("user-owner"),
    });
    prisma.property.update.mockResolvedValue({
      id: "prop-verified",
      status: PropertyStatus.APPROVED,
      isVerified: true,
    });

    await service.changeStatus("prop-verified", "moderator-1", {
      status: PropertyStatus.APPROVED,
      reason: "Verification completed",
    });

    expect(prisma.property.update).toHaveBeenCalledWith({
      where: { id: "prop-verified" },
      data: {
        status: PropertyStatus.APPROVED,
        isVerified: true,
        verifiedAt: expect.any(Date),
      },
    });
    expect(prisma.userRoleAssignment.upsert).toHaveBeenCalledWith({
      where: {
        userId_role: { userId: "user-owner", role: "OWNER" },
      },
      update: {},
      create: { userId: "user-owner", role: "OWNER" },
    });
    expect(prisma.ownerProfile.update).toHaveBeenCalledWith({
      where: { userId: "user-owner" },
      data: { verificationStatus: "VERIFIED" },
    });
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: "user-owner" },
      data: { status: "ACTIVE" },
    });
  });

  it("update allows an agent who belongs to the assigned agency", async () => {
    prisma.property.findUnique.mockResolvedValue({
      id: "prop-agency",
      status: PropertyStatus.DRAFT,
      price: 1000,
      currency: "USD",
      ...accessRelations(undefined, undefined, ["agency-agent-user"]),
    });
    prisma.property.update.mockResolvedValue({
      id: "prop-agency",
      title: "Updated by agency",
      status: PropertyStatus.DRAFT,
    });

    const result = await service.update("prop-agency", "agency-agent-user", {
      title: "Updated by agency",
    });

    expect(prisma.property.update).toHaveBeenCalledWith({
      where: { id: "prop-agency" },
      data: { title: "Updated by agency" },
    });
    expect(result.title).toBe("Updated by agency");
  });

  it("searchPublic pagination returns total independent of take", async () => {
    prisma.property.findMany.mockResolvedValue([{ id: "prop-12" }]);
    prisma.property.count.mockResolvedValue(42);

    const result = await service.searchPublic({ page: 3, limit: 5 });

    expect(prisma.property.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ status: PropertyStatus.PUBLISHED }),
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        skip: 10,
        take: 5,
      }),
    );
    expect(result.total).toBe(42);
    expect(result.page).toBe(3);
    expect(result.limit).toBe(5);
  });

  it("searchPublic excludes properties outside the requested geolocation radius", async () => {
    prisma.property.findMany
      .mockResolvedValueOnce([
        {
          id: "prop-far",
          latitude: 0,
          longitude: 0,
        },
        {
          id: "prop-near",
          latitude: -4.3224,
          longitude: 15.307,
        },
      ])
      .mockResolvedValueOnce([
        {
          id: "prop-near",
          status: PropertyStatus.PUBLISHED,
          latitude: -4.3224,
          longitude: 15.307,
        },
      ]);

    const result = await service.searchPublic({
      latitude: -4.3224,
      longitude: 15.307,
      radiusKm: 5,
      page: 1,
      limit: 20,
    });

    expect(result.items).toHaveLength(1);
    expect(result.items[0].id).toBe("prop-near");
    expect(result.total).toBe(1);
    expect(prisma.property.findMany.mock.calls[0][0]).not.toHaveProperty(
      "skip",
    );
    expect(prisma.property.findMany.mock.calls[0][0]).not.toHaveProperty(
      "take",
    );
    expect(prisma.property.findMany).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        where: { id: { in: ["prop-near"] } },
      }),
    );
  });

  it("searchPublic paginates after exact radius filtering and keeps the exact total", async () => {
    prisma.property.findMany
      .mockResolvedValueOnce([
        { id: "outside", latitude: 0, longitude: 0 },
        { id: "near-1", latitude: -4.3224, longitude: 15.307 },
        { id: "near-2", latitude: -4.323, longitude: 15.308 },
      ])
      .mockResolvedValueOnce([
        { id: "near-2", latitude: -4.323, longitude: 15.308 },
      ]);

    const result = await service.searchPublic({
      latitude: -4.3224,
      longitude: 15.307,
      radiusKm: 5,
      page: 2,
      limit: 1,
    });

    expect(result.items.map((property) => property.id)).toEqual(["near-2"]);
    expect(result.total).toBe(2);
    expect(result.page).toBe(2);
    expect(result.limit).toBe(1);
    expect(prisma.property.findMany).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ where: { id: { in: ["near-2"] } } }),
    );
  });

  it("searchPublic applies bounding box filtering in Prisma before pagination", async () => {
    prisma.property.findMany.mockResolvedValue([
      {
        id: "prop-in",
        status: PropertyStatus.PUBLISHED,
        latitude: -4.319,
        longitude: 15.305,
      },
    ]);
    prisma.property.count.mockResolvedValue(1);

    const result = await service.searchPublic({
      boundsNorth: -4.3,
      boundsSouth: -4.34,
      boundsEast: 15.32,
      boundsWest: 15.29,
      page: 1,
      limit: 20,
    });

    expect(result.items).toHaveLength(1);
    expect(result.items[0].id).toBe("prop-in");
    expect(result.total).toBe(1);
    expect(result.clustered).toBe(false);
    expect(prisma.property.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          AND: expect.arrayContaining([
            expect.objectContaining({
              latitude: { gte: -4.34, lte: -4.3 },
              longitude: { gte: 15.29, lte: 15.32 },
            }),
          ]),
        }),
        skip: 0,
        take: 20,
      }),
    );
  });

  it("searchPublic rejects a partial bounding box with 400", async () => {
    await expect(
      service.searchPublic({
        boundsNorth: -4.3,
        page: 1,
        limit: 20,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it("searchPublic rejects bounds and radius filters used together with 400", async () => {
    await expect(
      service.searchPublic({
        latitude: -4.3224,
        longitude: 15.307,
        radiusKm: 5,
        boundsNorth: -4.3,
        boundsSouth: -4.34,
        boundsEast: 15.32,
        boundsWest: 15.29,
        page: 1,
        limit: 20,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it("searchPublic rejects incomplete radius parameters with 400", async () => {
    await expect(
      service.searchPublic({
        latitude: -4.3224,
        longitude: 15.307,
        page: 1,
        limit: 20,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it("searchPublic sets clustered true only when the number of results exceeds the threshold", async () => {
    prisma.property.findMany.mockResolvedValue(
      Array.from({ length: 20 }, (_, index) => ({
        id: `prop-${index}`,
        status: PropertyStatus.PUBLISHED,
        latitude: -4.32,
        longitude: 15.3,
      })),
    );
    prisma.property.count.mockResolvedValue(201);

    const result = await service.searchPublic({
      boundsNorth: -4.3,
      boundsSouth: -4.34,
      boundsEast: 15.32,
      boundsWest: 15.29,
      page: 1,
      limit: 20,
    });

    expect(result.clustered).toBe(true);
    expect(result.items).toHaveLength(20);
  });

  it("searchInternal allows agent roles", async () => {
    prisma.property.findMany.mockResolvedValue([{ id: "prop-13" }]);
    prisma.property.count.mockResolvedValue(1);

    const result = await service.searchInternal({ page: 1, limit: 10 }, [
      "AGENT",
    ]);

    expect(prisma.property.findMany).toHaveBeenCalledWith({
      where: expect.objectContaining({}),
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      skip: 0,
      take: 10,
    });
    expect(result.total).toBe(1);
  });

  it("searchInternal rejects simple client roles with ForbiddenException", async () => {
    await expect(
      service.searchInternal({ page: 1, limit: 10 }, ["CLIENT"]),
    ).rejects.toThrow(ForbiddenException);
    expect(prisma.property.findMany).not.toHaveBeenCalled();
    expect(prisma.property.count).not.toHaveBeenCalled();
  });

  it("Appointments module does not import PropertiesService for status changes", () => {
    const appointmentsModule = readFileSync(
      join(__dirname, "../src/modules/appointments/appointments.module.ts"),
      "utf8",
    );

    expect(appointmentsModule).not.toContain("PropertiesService");
    expect(appointmentsModule).not.toContain("properties.service");
  });
});
