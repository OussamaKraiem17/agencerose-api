import { INestApplication, ValidationPipe } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { ConfigService } from "@nestjs/config";
import * as jwt from "jsonwebtoken";
import request from "supertest";
import { AppModule } from "../src/app.module";
import { PrismaService } from "../src/prisma/prisma.service";
import { REFRESH_TOKEN_COOKIE } from "../src/modules/auth/refresh-cookie";
import * as argon2 from "argon2";
import { EmailVerificationEmailService } from "../src/modules/auth/email-verification-email.service";

jest.setTimeout(30000);

describe("AuthController (e2e)", () => {
  let app: INestApplication;
  let prisma: any;
  let accessSecret: string;
  let refreshSecret: string;

  const activeUser = (overrides: Record<string, unknown> = {}) => ({
    id: "u-1",
    email: "alice@example.com",
    phone: null,
    passwordHash: "",
    status: "ACTIVE",
    internalRole: null,
    roles: [],
    ...overrides,
  });

  const getRefreshCookie = (response: request.Response) => {
    const setCookie = response.headers["set-cookie"] as unknown as
      string[] | undefined;
    const serialized = setCookie?.find((cookie) =>
      cookie.startsWith("agence_rose_refresh="),
    );
    if (!serialized) throw new Error("Refresh cookie was not set");

    const pair = serialized.split(";")[0];
    return {
      pair,
      token: decodeURIComponent(pair.slice(pair.indexOf("=") + 1)),
      serialized,
    };
  };

  beforeAll(async () => {
    prisma = {
      user: {
        findUnique: jest.fn(),
        create: jest.fn(),
        delete: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
      },
      userRoleAssignment: {
        createMany: jest.fn(),
      },
      session: {
        create: jest.fn(),
        findMany: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
      },
    };
    prisma.$transaction = jest.fn(async (callback: (tx: any) => unknown) =>
      callback(prisma),
    );

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(prisma)
      .overrideProvider(EmailVerificationEmailService)
      .useValue({ sendVerificationCode: jest.fn() })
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

    const config = app.get(ConfigService);
    accessSecret = config.getOrThrow<string>("JWT_ACCESS_SECRET");
    refreshSecret = config.getOrThrow<string>("JWT_REFRESH_SECRET");
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  it("POST /auth/register valide et n’expose pas passwordHash", async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.user.create.mockResolvedValue({
      id: "u-1",
      email: "alice@example.com",
      phone: null,
      firstName: "Alice",
      lastName: "Dupont",
      status: "PENDING_VERIFICATION",
      consentMarketing: false,
      consentWhatsapp: false,
    });

    const response = await request(app.getHttpServer())
      .post("/api/v1/auth/register")
      .send({
        email: "alice@example.com",
        password: "Password123",
        firstName: "Alice",
        lastName: "Dupont",
      })
      .expect(201);

    expect(response.body).not.toHaveProperty("passwordHash");
    expect(response.body.verificationRequired).toBe(true);
  });

  it("POST /auth/verify-email active le compte avec un code valide", async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: "u-1",
      email: "alice@example.com",
      status: "PENDING_VERIFICATION",
      emailVerificationCodeHash: await argon2.hash("123456"),
      emailVerificationCodeExpiresAt: new Date(Date.now() + 60_000),
      emailVerificationAttempts: 0,
    });
    prisma.user.updateMany.mockResolvedValue({ count: 1 });

    await request(app.getHttpServer())
      .post("/api/v1/auth/verify-email")
      .send({ email: "alice@example.com", code: "123456" })
      .expect(200)
      .expect(({ body }) => expect(body.verified).toBe(true));

    expect(prisma.user.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: "ACTIVE" }),
      }),
    );
  });

  it("POST /auth/register renvoie 409 si email existant", async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: "u-1",
      email: "alice@example.com",
    });

    await request(app.getHttpServer())
      .post("/api/v1/auth/register")
      .send({
        email: "alice@example.com",
        password: "Password123",
        firstName: "Alice",
        lastName: "Dupont",
      })
      .expect(409);
  });

  it("POST /auth/register refuses client-supplied roles", async () => {
    await request(app.getHttpServer())
      .post("/api/v1/auth/register")
      .send({
        email: "alice@example.com",
        password: "Password123",
        firstName: "Alice",
        lastName: "Dupont",
        roles: ["AGENT"],
      })
      .expect(400);
  });

  it("POST /auth/login renvoie l access token et pose un cookie HttpOnly", async () => {
    const hash = await argon2.hash("Password123");
    prisma.user.findUnique.mockResolvedValue(
      activeUser({ passwordHash: hash }),
    );
    prisma.session.create.mockResolvedValue({ id: "s-1" });
    prisma.user.update = jest.fn().mockResolvedValue({});

    const response = await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .set("User-Agent", "AuthE2E/1.0")
      .send({ email: "alice@example.com", password: "Password123" })
      .expect(200);

    expect(response.body).toHaveProperty("accessToken");
    expect(response.body).not.toHaveProperty("refreshToken");
    expect(() =>
      jwt.verify(response.body.accessToken, accessSecret),
    ).not.toThrow();
    const refreshCookie = getRefreshCookie(response);
    expect(refreshCookie.serialized).toContain("HttpOnly");
    expect(refreshCookie.serialized).toContain("SameSite=Lax");
    expect(refreshCookie.serialized).toContain("Path=/api/v1/auth");
    expect(() => jwt.verify(refreshCookie.token, refreshSecret)).not.toThrow();
    expect(prisma.session.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        refreshToken: expect.not.stringMatching(/^eyJ/),
        ipAddress: expect.any(String),
        userAgent: expect.any(String),
      }),
    });
  });

  it("POST /auth/login avec mauvais mot de passe renvoie 401", async () => {
    const hash = await argon2.hash("Password123");
    prisma.user.findUnique.mockResolvedValue(
      activeUser({ passwordHash: hash }),
    );

    await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .send({ email: "alice@example.com", password: "WrongPassword1" })
      .expect(401);
  });

  it("POST /auth/logout sans token renvoie 401", async () => {
    await request(app.getHttpServer())
      .post("/api/v1/auth/logout")
      .send({})
      .expect(401);
  });

  it("POST /auth/logout avec token valide renvoie 200", async () => {
    const hash = await argon2.hash("Password123");
    prisma.user.findUnique.mockResolvedValue(
      activeUser({ passwordHash: hash }),
    );

    const loginResponse = await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .send({ email: "alice@example.com", password: "Password123" })
      .expect(200);

    const refreshCookie = getRefreshCookie(loginResponse);
    const refreshTokenHash = await argon2.hash(refreshCookie.token);

    prisma.session.findMany.mockResolvedValue([
      {
        id: "s-1",
        userId: "u-1",
        refreshToken: refreshTokenHash,
        revokedAt: null,
      },
    ]);

    await request(app.getHttpServer())
      .post("/api/v1/auth/logout")
      .set("Cookie", refreshCookie.pair)
      .send({})
      .expect(200)
      .expect("set-cookie", /agence_rose_refresh=;/);
  });

  it("POST /auth/refresh preserves current role claims", async () => {
    const passwordHash = await argon2.hash("Password123");
    prisma.user.findUnique
      .mockResolvedValueOnce(
        activeUser({
          passwordHash,
          roles: [{ role: "OWNER" }],
        }),
      )
      .mockResolvedValueOnce(
        activeUser({
          passwordHash,
          roles: [{ role: "OWNER" }, { role: "AGENT" }],
        }),
      );

    const loginResponse = await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .send({ email: "alice@example.com", password: "Password123" })
      .expect(200);

    const refreshCookie = getRefreshCookie(loginResponse);
    prisma.session.findMany.mockResolvedValue([
      {
        id: "session-1",
        userId: "u-1",
        refreshToken: await argon2.hash(refreshCookie.token),
        revokedAt: null,
      },
    ]);
    prisma.session.updateMany.mockResolvedValue({ count: 1 });

    const refreshResponse = await request(app.getHttpServer())
      .post("/api/v1/auth/refresh")
      .set("Cookie", refreshCookie.pair)
      .send({})
      .expect(200);

    const claims = jwt.decode(
      refreshResponse.body.accessToken,
    ) as jwt.JwtPayload;
    expect(claims.sub).toBe("u-1");
    expect(claims.roles).toEqual(["OWNER", "AGENT"]);
    expect(claims.internalRole).toBeNull();
    expect(claims.type).toBe("access");
    expect(refreshResponse.body).not.toHaveProperty("refreshToken");
    expect(getRefreshCookie(refreshResponse).token).not.toBe(
      refreshCookie.token,
    );
  });

  it("POST /auth/refresh refuse une requete sans cookie ni corps legacy", async () => {
    await request(app.getHttpServer())
      .post("/api/v1/auth/refresh")
      .send({})
      .expect(401)
      .expect("set-cookie", /agence_rose_refresh=;/);
  });

  it("POST /auth/refresh refuse une origine navigateur non autorisee", async () => {
    await request(app.getHttpServer())
      .post("/api/v1/auth/refresh")
      .set("Origin", "https://attacker.example")
      .send({ refreshToken: "untrusted-origin-token" })
      .expect(403);

    expect(prisma.session.findMany).not.toHaveBeenCalled();
  });

  it("POST /auth/refresh accepte les origines locales de développement autorisées par CORS", async () => {
    await request(app.getHttpServer())
      .post("/api/v1/auth/refresh")
      .set("Origin", "http://127.0.0.1:5173")
      .send({})
      .expect(401);

    expect(prisma.session.findMany).not.toHaveBeenCalled();
  });

  it("preserve le cookie lors d une course de rotation recente", async () => {
    const recentlyRotatedToken = jwt.sign(
      { sub: "u-1", type: "refresh", jti: "recently-rotated-token" },
      refreshSecret,
      { expiresIn: "7d" },
    );
    prisma.session.findMany.mockResolvedValue([
      {
        id: "recently-rotated-session",
        userId: "u-1",
        refreshToken: await argon2.hash(recentlyRotatedToken),
        revokedAt: new Date(),
      },
    ]);

    const response = await request(app.getHttpServer())
      .post("/api/v1/auth/refresh")
      .set("Cookie", `${REFRESH_TOKEN_COOKIE}=${recentlyRotatedToken}`)
      .send({})
      .expect(401);

    expect(response.body).toMatchObject({ code: "REFRESH_TOKEN_ROTATED" });
    expect(response.headers["set-cookie"]).toBeUndefined();
    expect(prisma.session.updateMany).not.toHaveBeenCalledWith({
      where: { userId: "u-1", revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
  });

  it("accepte encore temporairement le refresh token dans le corps JSON", async () => {
    const legacyToken = jwt.sign(
      { sub: "u-1", type: "refresh", jti: "legacy-token" },
      refreshSecret,
      { expiresIn: "7d" },
    );
    prisma.session.findMany.mockResolvedValue([
      {
        id: "legacy-session",
        userId: "u-1",
        refreshToken: await argon2.hash(legacyToken),
        revokedAt: null,
      },
    ]);
    prisma.session.updateMany.mockResolvedValue({ count: 1 });
    prisma.user.findUnique.mockResolvedValue(activeUser());

    const response = await request(app.getHttpServer())
      .post("/api/v1/auth/refresh")
      .send({ refreshToken: legacyToken })
      .expect(200);

    expect(response.body).not.toHaveProperty("refreshToken");
    expect(getRefreshCookie(response).token).toBeTruthy();
  });

  it("refuse un access token des que le compte est suspendu", async () => {
    prisma.user.findUnique.mockResolvedValue(
      activeUser({ status: "SUSPENDED", deletedAt: null }),
    );
    const accessToken = jwt.sign(
      { sub: "u-1", type: "access", roles: ["CLIENT"] },
      accessSecret,
      { expiresIn: "15m" },
    );

    await request(app.getHttpServer())
      .get("/api/v1/users/me")
      .set("Authorization", `Bearer ${accessToken}`)
      .expect(401);
  });

  it("POST /auth/refresh revokes every active session when a token is reused", async () => {
    const reusedToken = jwt.sign(
      { sub: "u-1", type: "refresh", jti: "reused-token" },
      refreshSecret,
      { expiresIn: "7d" },
    );
    prisma.session.findMany.mockResolvedValue([
      {
        id: "revoked-session",
        userId: "u-1",
        refreshToken: await argon2.hash(reusedToken),
        revokedAt: new Date(Date.now() - 60_000),
      },
    ]);

    await request(app.getHttpServer())
      .post("/api/v1/auth/refresh")
      .send({ refreshToken: reusedToken })
      .expect(401);

    expect(prisma.session.updateMany).toHaveBeenCalledWith({
      where: { userId: "u-1", revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
  });
});
