import { INestApplication, ValidationPipe } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { ConfigService } from "@nestjs/config";
import * as jwt from "jsonwebtoken";
import * as request from "supertest";
import { AppModule } from "../src/app.module";
import { PrismaService } from "../src/prisma/prisma.service";

jest.setTimeout(30000);

describe("UsersController (e2e)", () => {
  let app: INestApplication;
  let prisma: any;
  let accessSecret: string;

  beforeAll(async () => {
    prisma = {
      user: {
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        update: jest.fn(),
      },
      userRoleAssignment: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        upsert: jest.fn(),
      },
      ownerProfile: {
        create: jest.fn(),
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
    accessSecret = app
      .get(ConfigService)
      .getOrThrow<string>("JWT_ACCESS_SECRET");
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  const token = (payload: Record<string, unknown>) =>
    jwt.sign(
      { roles: [], internalRole: null, type: "access", ...payload },
      accessSecret,
      { expiresIn: "15m" },
    );

  it("GET /users/me without a token returns 401", async () => {
    await request(app.getHttpServer()).get("/api/v1/users/me").expect(401);
  });

  it("GET /users/me returns the current user without passwordHash", async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: "u-1",
      email: "alice@example.com",
      roles: [],
      passwordHash: "secret",
    });

    const response = await request(app.getHttpServer())
      .get("/api/v1/users/me")
      .set("Authorization", `Bearer ${token({ userId: "u-1" })}`)
      .expect(200);

    expect(response.body).not.toHaveProperty("passwordHash");
  });

  it("POST /users/me/roles rejects direct self-assignment", async () => {
    await request(app.getHttpServer())
      .post("/api/v1/users/me/roles")
      .set("Authorization", `Bearer ${token({ userId: "u-1" })}`)
      .send({ role: "OWNER" })
      .expect(403);
  });

  it("POST /users/me/owner-profile creates the profile without OWNER assignment", async () => {
    prisma.user.findUnique.mockResolvedValue({ id: "u-1", ownerProfile: null });
    prisma.ownerProfile.create.mockResolvedValue({
      id: "owner-1",
      userId: "u-1",
      verificationStatus: "PENDING",
    });

    const response = await request(app.getHttpServer())
      .post("/api/v1/users/me/owner-profile")
      .set(
        "Authorization",
        `Bearer ${token({ userId: "u-1", roles: ["CLIENT"] })}`,
      )
      .expect(201);

    expect(response.body.id).toBe("owner-1");
    expect(prisma.userRoleAssignment.upsert).not.toHaveBeenCalled();
  });

  it("POST /users/me/agent-request creates PENDING request without AGENT role", async () => {
    prisma.user.findUnique.mockResolvedValue({ id: "u-1", agentProfile: null });
    prisma.agentProfile.create.mockResolvedValue({
      id: "agent-1",
      userId: "u-1",
      verificationStatus: "PENDING",
    });

    const response = await request(app.getHttpServer())
      .post("/api/v1/users/me/agent-request")
      .set(
        "Authorization",
        `Bearer ${token({ userId: "u-1", roles: ["CLIENT"] })}`,
      )
      .send({ specialties: ["RESIDENTIAL"], languages: ["fr"] })
      .expect(201);

    expect(response.body.verificationStatus).toBe("PENDING");
    expect(prisma.userRoleAssignment.create).not.toHaveBeenCalled();
  });

  it("POST /users/:id/roles lets an ADMIN approve an agent request", async () => {
    prisma.user.findUnique
      .mockResolvedValueOnce({
        id: "admin-1",
        status: "ACTIVE",
        deletedAt: null,
        internalRole: "ADMIN",
        roles: [],
      })
      .mockResolvedValueOnce({
        id: "u-1",
        ownerProfile: null,
        agentProfile: { id: "agent-1", verificationStatus: "PENDING" },
        promoterProfile: null,
      })
      .mockResolvedValueOnce({
        id: "u-1",
        email: "alice@example.com",
        roles: [{ role: "CLIENT" }, { role: "AGENT" }],
      });
    prisma.userRoleAssignment.findUnique.mockResolvedValue(null);
    prisma.userRoleAssignment.create.mockResolvedValue({
      id: "role-agent",
      userId: "u-1",
      role: "AGENT",
    });
    prisma.agentProfile.update.mockResolvedValue({
      id: "agent-1",
      verificationStatus: "VERIFIED",
    });

    const response = await request(app.getHttpServer())
      .post("/api/v1/users/u-1/roles")
      .set(
        "Authorization",
        `Bearer ${token({ userId: "admin-1", internalRole: "ADMIN" })}`,
      )
      .send({ role: "AGENT" })
      .expect(201);

    expect(response.body.roles).toEqual(["CLIENT", "AGENT"]);
    expect(prisma.agentProfile.update).toHaveBeenCalledWith({
      where: { userId: "u-1" },
      data: { verificationStatus: "VERIFIED" },
    });
  });
});
