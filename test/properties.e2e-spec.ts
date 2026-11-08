import { INestApplication, ValidationPipe } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { JwtService } from "@nestjs/jwt";
import { ConfigService } from "@nestjs/config";
import * as argon2 from "argon2";
import * as request from "supertest";
import { AppModule } from "../src/app.module";
import { PrismaService } from "../src/prisma/prisma.service";

jest.setTimeout(30000);

describe("PropertiesController (e2e)", () => {
  let app: INestApplication;
  let prisma: any;
  let jwtService: JwtService;

  beforeAll(async () => {
    prisma = {
      property: {
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        findMany: jest.fn(),
        count: jest.fn(),
      },
      propertyMedia: {
        create: jest.fn(),
        findUnique: jest.fn(),
        delete: jest.fn(),
      },
      propertyDocument: {
        create: jest.fn(),
        findMany: jest.fn(),
      },
      propertyPriceHistory: {
        create: jest.fn(),
      },
      auditLog: {
        create: jest.fn(),
      },
      propertyStatusHistory: {
        create: jest.fn(),
      },
      favorite: {
        findUnique: jest.fn(),
        create: jest.fn(),
        delete: jest.fn(),
        findMany: jest.fn(),
      },
      user: {
        findUnique: jest.fn(),
        update: jest.fn(),
        create: jest.fn(),
      },
      userRoleAssignment: {
        createMany: jest.fn(),
      },
      ownerProfile: {
        upsert: jest.fn(),
      },
      agentProfile: {
        upsert: jest.fn(),
      },
      session: {
        create: jest.fn(),
        findMany: jest.fn(),
        update: jest.fn(),
      },
    };

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(prisma)
      .compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.setGlobalPrefix("api/v1");
    await app.init();

    jwtService = new JwtService({
      secret: app.get(ConfigService).getOrThrow<string>("JWT_ACCESS_SECRET"),
    });
  });

  beforeEach(() => {
    jest.resetAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  const tokenForRole = (role: string) => {
    const userId = `${role.toLowerCase()}-1`;
    const internalRoles = ["MANAGER", "MODERATOR", "FINANCE", "ADMIN", "SUPER_ADMIN"];
    prisma.user.findUnique.mockResolvedValue({
      id: userId,
      status: "ACTIVE",
      deletedAt: null,
      roles: internalRoles.includes(role) ? [] : [{ role }],
      internalRole: internalRoles.includes(role) ? role : null,
    });
    return jwtService.sign({
      userId,
      roles: [role],
      internalRole: null,
      type: "access",
    });
  };

  it("GET /properties sans filtre retourne uniquement des biens publiés", async () => {
    prisma.property.findMany.mockResolvedValue([
      { id: "prop-1", status: "PUBLISHED" },
    ]);
    prisma.property.count.mockResolvedValue(1);

    const response = await request(app.getHttpServer())
      .get("/api/v1/properties")
      .expect(200);

    expect(response.body).toEqual({
      items: [{ id: "prop-1", status: "PUBLISHED" }],
      total: 1,
      page: 1,
      limit: 20,
      clustered: false,
    });
    expect(prisma.property.findMany).toHaveBeenCalled();
    expect(prisma.property.count).toHaveBeenCalled();
  });

  it("GET /properties refuse le filtre de statut interne", async () => {
    await request(app.getHttpServer())
      .get("/api/v1/properties?status=DRAFT")
      .expect(400);

    expect(prisma.property.findMany).not.toHaveBeenCalled();
  });

  it("protects stored CRM prices from unauthenticated and external users", async () => {
    await request(app.getHttpServer()).get("/api/v1/crm/internal/properties").expect(401);
    for (const role of ["OWNER", "CLIENT", "AGENT"]) {
      const token = tokenForRole(role);
      await request(app.getHttpServer())
        .get("/api/v1/crm/internal/properties")
        .set("Authorization", `Bearer ${token}`)
        .expect(403);
      await request(app.getHttpServer())
        .patch("/api/v1/crm/internal/properties/prop-1")
        .set("Authorization", `Bearer ${token}`)
        .send({ hidePrice: false })
        .expect(403);
    }
    expect(prisma.property.findMany).not.toHaveBeenCalled();
    expect(prisma.property.update).not.toHaveBeenCalled();
  });

  it.each(["MANAGER", "MODERATOR", "FINANCE", "ADMIN", "SUPER_ADMIN"])(
    "lets %s read hidden CRM prices while public search redacts them",
    async (role) => {
      prisma.property.findMany.mockResolvedValue([{
        id: "prop-1", status: "PUBLISHED", hidePrice: true,
        priceType: "RANGE", price: "400000", priceMin: "400000", priceMax: "500000",
      }]);
      prisma.property.count.mockResolvedValue(1);
      const token = tokenForRole(role);
      const internal = await request(app.getHttpServer())
        .get("/api/v1/crm/internal/properties?page=2&limit=20")
        .set("Authorization", `Bearer ${token}`)
        .expect(200);
      expect(internal.body.items[0]).toMatchObject({
        price: "400000", priceMin: "400000", priceMax: "500000", hidePrice: true,
      });
      expect(prisma.property.findMany).toHaveBeenLastCalledWith(expect.objectContaining({
        where: { status: "PUBLISHED" }, skip: 20, take: 20,
      }));
      const publicResult = await request(app.getHttpServer()).get("/api/v1/properties").expect(200);
      expect(publicResult.body.items[0]).toMatchObject({ price: null, priceMin: null, priceMax: null });
    },
  );

  it("lets a CRM member change pricing and visibility without unpublishing the listing", async () => {
    let property = {
      id: "prop-1", title: "Villa", status: "PUBLISHED", currency: "USD",
      owner: { userId: "owner-1" }, agency: null, agent: null,
      priceType: "FIXED", price: 400000, priceMin: null, priceMax: null, hidePrice: false,
    };
    prisma.property.findUnique.mockImplementation(async () => property);
    prisma.property.findMany.mockImplementation(async () => [property]);
    prisma.property.count.mockResolvedValue(1);
    prisma.property.update.mockImplementation(async ({ data }: { data: Partial<typeof property> }) => {
      property = { ...property, ...data };
      return property;
    });
    const token = tokenForRole("MODERATOR");
    const patch = (data: Record<string, unknown>) => request(app.getHttpServer())
      .patch("/api/v1/crm/internal/properties/prop-1")
      .set("Authorization", `Bearer ${token}`).send(data);
    const saved = await patch({ priceType: "RANGE", priceMin: 450000, priceMax: 600000, hidePrice: true }).expect(200);
    expect(saved.body).toMatchObject({ status: "PUBLISHED", price: 450000, priceMin: 450000, priceMax: 600000, hidePrice: true });
    const hidden = await request(app.getHttpServer()).get("/api/v1/properties").expect(200);
    expect(hidden.body.items[0]).toMatchObject({ price: null, priceMin: null, priceMax: null });
    await patch({ hidePrice: false }).expect(200);
    const shown = await request(app.getHttpServer()).get("/api/v1/properties").expect(200);
    expect(shown.body.items[0]).toMatchObject({ priceMin: 450000, priceMax: 600000, hidePrice: false });
    await patch({ priceMax: 100 }).expect(400);
    await patch({ price: -1, priceType: "FIXED" }).expect(400);
    const fixed = await patch({ priceType: "FIXED", price: 550000 }).expect(200);
    expect(fixed.body).toMatchObject({ price: 550000, priceMin: null, priceMax: null, status: "PUBLISHED" });
    expect(prisma.propertyStatusHistory.create).not.toHaveBeenCalled();
    expect(prisma.propertyPriceHistory.create).toHaveBeenCalledWith({ data: expect.objectContaining({ changedById: "moderator-1", price: 550000 }) });
  });

  it("POST /properties sans token renvoie 401", async () => {
    await request(app.getHttpServer())
      .post("/api/v1/properties")
      .send({
        title: "Test",
        type: "APARTMENT",
        transactionType: "SALE",
        price: 100000,
        currency: "USD",
      })
      .expect(401);
  });

  it("POST /properties avec token CLIENT renvoie 403", async () => {
    const passwordHash = await argon2.hash("Password123");
    prisma.user.findUnique
      .mockResolvedValueOnce({
        id: "client-1",
        email: "client@example.com",
        phone: null,
        passwordHash,
        status: "ACTIVE",
        internalRole: null,
        roles: [{ role: "CLIENT" }],
      })
      .mockResolvedValueOnce({
        id: "client-1",
        status: "ACTIVE",
        deletedAt: null,
        internalRole: null,
        roles: [{ role: "CLIENT" }],
      })
      .mockResolvedValueOnce({
        id: "client-1",
        roles: [{ role: "CLIENT" }],
        ownerProfile: null,
        agentProfile: null,
      });
    prisma.session.create.mockResolvedValueOnce({ id: "client-session" });

    const loginResponse = await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .send({ email: "client@example.com", password: "Password123" })
      .expect(200);

    await request(app.getHttpServer())
      .post("/api/v1/properties")
      .set("Authorization", `Bearer ${loginResponse.body.accessToken}`)
      .send({
        reference: "CLIENT-TEST",
        title: "Test",
        type: "APARTMENT",
        transactionType: "SALE",
        price: 100000,
        currency: "USD",
      })
      .expect(403);
  });

  it("POST /properties stocke le profil propriétaire lié au User.id authentifié", async () => {
    const passwordHash = await argon2.hash("Password123");
    prisma.property.findUnique.mockResolvedValueOnce(null);
    prisma.user.findUnique
      .mockResolvedValueOnce({
        id: "owner-1",
        email: "owner@example.com",
        phone: null,
        passwordHash,
        status: "ACTIVE",
        internalRole: null,
        roles: [{ role: "OWNER" }],
      })
      .mockResolvedValueOnce({
        id: "owner-1",
        status: "ACTIVE",
        deletedAt: null,
        internalRole: null,
        roles: [{ role: "OWNER" }],
      })
      .mockResolvedValueOnce({
        id: "owner-1",
        roles: [{ role: "OWNER" }],
        ownerProfile: { id: "owner-profile-1", userId: "owner-1" },
        agentProfile: null,
      });
    prisma.session.create.mockResolvedValueOnce({ id: "owner-session" });
    prisma.property.create.mockResolvedValueOnce({
      id: "prop-created",
      status: "DRAFT",
      latitude: null,
      longitude: null,
    });

    const loginResponse = await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .send({ email: "owner@example.com", password: "Password123" })
      .expect(200);

    await request(app.getHttpServer())
      .post("/api/v1/properties")
      .set("Authorization", `Bearer ${loginResponse.body.accessToken}`)
      .send({
        reference: "IGNORED-BY-SERVICE",
        title: "Owner property",
        type: "APARTMENT",
        transactionType: "SALE",
        price: 100000,
        currency: "USD",
      })
      .expect(201);

    expect(prisma.property.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        ownerId: "owner-profile-1",
        agentId: undefined,
        agencyId: undefined,
        status: "DRAFT",
      }),
    });
  });

  it("GET /properties/:id autorise le User.id lié au profil propriétaire", async () => {
    const ownerToken = tokenForRole("OWNER");
    prisma.property.findUnique.mockResolvedValueOnce({
      id: "prop-draft",
      status: "DRAFT",
      ownerId: "owner-profile-1",
      owner: { userId: "owner-1" },
      agent: null,
      agency: null,
    });

    const response = await request(app.getHttpServer())
      .get("/api/v1/properties/prop-draft")
      .set("Authorization", `Bearer ${ownerToken}`)
      .expect(200);

    expect(response.body).toEqual(
      expect.objectContaining({
        id: "prop-draft",
        status: "DRAFT",
        ownerId: "owner-profile-1",
        agent: null,
        agency: null,
      }),
    );
  });

  it("PATCH /properties/:id par un utilisateur non propriétaire ni agent renvoie 403", async () => {
    const token = tokenForRole("OWNER");
    prisma.property.findUnique.mockResolvedValue({
      id: "prop-2",
      owner: { userId: "other-user" },
      agent: { userId: "other-agent" },
      agency: { agents: [{ userId: "other-agency-agent" }] },
      status: "DRAFT",
      price: 100000,
      currency: "USD",
    });

    await request(app.getHttpServer())
      .patch("/api/v1/properties/prop-2")
      .set("Authorization", `Bearer ${token}`)
      .send({ title: "Updated title" })
      .expect(403);
  });

  it("POST /properties/:id/geocode par un utilisateur non propriétaire ni agent renvoie 403", async () => {
    const clientToken = tokenForRole("CLIENT");
    prisma.property.findUnique.mockResolvedValue({
      id: "prop-geo-1",
      owner: { userId: "owner-2" },
      agent: { userId: "agent-2" },
      agency: { agents: [] },
    });

    await request(app.getHttpServer())
      .post("/api/v1/properties/prop-geo-1/geocode")
      .set("Authorization", `Bearer ${clientToken}`)
      .expect(403);
  });

  it("POST /properties/:id/status avec transition invalide renvoie 400 avec message clair", async () => {
    const token = tokenForRole("AGENT");
    prisma.property.findUnique.mockResolvedValue({
      id: "prop-3",
      status: "DRAFT",
    });

    const response = await request(app.getHttpServer())
      .post("/api/v1/properties/prop-3/status")
      .set("Authorization", `Bearer ${token}`)
      .send({ status: "SOLD_RENTED", reason: "Invalid jump" })
      .expect(400);

    expect(response.body.message).toContain(
      "Transition from DRAFT to SOLD_RENTED is not allowed",
    );
  });

  it("GET /properties/internal/search par un CLIENT simple renvoie 403", async () => {
    const clientToken = tokenForRole("CLIENT");

    await request(app.getHttpServer())
      .get("/api/v1/properties/internal/search")
      .set("Authorization", `Bearer ${clientToken}`)
      .expect(403);
  });

  it("GET /properties/internal/search par un AGENT renvoie 200 et inclut des biens non publiés", async () => {
    const agentToken = tokenForRole("AGENT");
    prisma.property.findMany.mockResolvedValue([
      { id: "prop-4", status: "DRAFT" },
      { id: "prop-5", status: "PUBLISHED" },
    ]);
    prisma.property.count.mockResolvedValue(2);

    const response = await request(app.getHttpServer())
      .get("/api/v1/properties/internal/search")
      .set("Authorization", `Bearer ${agentToken}`)
      .expect(200);

    expect(response.body.items).toEqual([
      { id: "prop-4", status: "DRAFT" },
      { id: "prop-5", status: "PUBLISHED" },
    ]);
    expect(response.body.total).toBe(2);
  });

  it("GET /properties/favorites/me ne montre pas les favoris d’un autre utilisateur", async () => {
    const user1Token = tokenForRole("CLIENT");
    prisma.favorite.findMany.mockResolvedValueOnce([
      {
        id: "fav-1",
        userId: "user-1",
        propertyId: "prop-1",
        property: { id: "prop-1", title: "Nice place" },
      },
    ]);

    const response = await request(app.getHttpServer())
      .get("/api/v1/properties/favorites/me")
      .set("Authorization", `Bearer ${user1Token}`)
      .expect(200);

    expect(response.body).toEqual([
      {
        id: "fav-1",
        userId: "user-1",
        propertyId: "prop-1",
        property: { id: "prop-1", title: "Nice place" },
      },
    ]);
  });

  it("POST /properties/:id/media crée un média pour l’agent assigné", async () => {
    const agentToken = tokenForRole("AGENT");
    prisma.property.findUnique.mockResolvedValueOnce({
      id: "prop-5",
      owner: { userId: "owner-1" },
      agent: { userId: "agent-1" },
      agency: null,
    });
    prisma.propertyMedia.create.mockResolvedValueOnce({
      id: "media-1",
      propertyId: "prop-5",
      type: "PHOTO",
      url: "https://example.com/photo.jpg",
    });

    const response = await request(app.getHttpServer())
      .post("/api/v1/properties/prop-5/media")
      .set("Authorization", `Bearer ${agentToken}`)
      .send({ type: "PHOTO", url: "https://example.com/photo.jpg" })
      .expect(201);

    expect(response.body).toEqual({
      id: "media-1",
      propertyId: "prop-5",
      type: "PHOTO",
      url: "https://example.com/photo.jpg",
    });
  });

  it("GET /properties/:id/documents autorise un MODERATOR", async () => {
    const moderatorToken = tokenForRole("MODERATOR");
    prisma.property.findUnique.mockResolvedValueOnce({
      id: "prop-6",
      owner: { userId: "owner-1" },
      agent: { userId: "agent-1" },
      agency: null,
    });
    prisma.propertyDocument.findMany.mockResolvedValueOnce([
      {
        id: "doc-1",
        propertyId: "prop-6",
        type: "TITLE",
        url: "https://example.com/title.pdf",
        isPrivate: true,
      },
    ]);

    const response = await request(app.getHttpServer())
      .get("/api/v1/properties/prop-6/documents")
      .set("Authorization", `Bearer ${moderatorToken}`)
      .expect(200);

    expect(response.body).toEqual([
      {
        id: "doc-1",
        propertyId: "prop-6",
        type: "TITLE",
        url: "https://example.com/title.pdf",
        isPrivate: true,
      },
    ]);
  });

  it("POST /properties/:id/documents crée un document privé pour le propriétaire", async () => {
    const ownerToken = tokenForRole("OWNER");
    prisma.property.findUnique.mockResolvedValueOnce({
      id: "prop-7",
      owner: { userId: "owner-1" },
      agent: { userId: "agent-1" },
      agency: null,
    });
    prisma.propertyDocument.create.mockResolvedValueOnce({
      id: "doc-2",
      propertyId: "prop-7",
      type: "CONTRACT",
      url: "https://example.com/contract.pdf",
      isPrivate: true,
    });

    const response = await request(app.getHttpServer())
      .post("/api/v1/properties/prop-7/documents")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ type: "CONTRACT", url: "https://example.com/contract.pdf" })
      .expect(201);

    expect(response.body).toEqual({
      id: "doc-2",
      propertyId: "prop-7",
      type: "CONTRACT",
      url: "https://example.com/contract.pdf",
      isPrivate: true,
    });
  });
});
