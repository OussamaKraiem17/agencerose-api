import {
  BadRequestException,
  ConflictException,
  UnauthorizedException,
} from "@nestjs/common";
import { ExternalRole, UserStatus } from "@prisma/client";
import * as argon2 from "argon2";
import { AuthService } from "../src/modules/auth/auth.service";

describe("AuthService", () => {
  let prisma: any;
  let accessJwtService: any;
  let refreshJwtService: any;
  let service: AuthService;

  beforeEach(() => {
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
      $transaction: jest.fn(async (callback: (tx: any) => unknown) =>
        callback(prisma),
      ),
    };

    accessJwtService = {
      sign: jest.fn(() => "access-token"),
    };
    refreshJwtService = {
      sign: jest.fn(() => "refresh-token"),
      verify: jest.fn(),
    };

    service = new AuthService(prisma, accessJwtService, refreshJwtService, {
      sendVerificationCode: jest.fn(),
    } as any);
  });

  it("register rejects duplicate email and missing identifiers and creates a default CLIENT assignment", async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: "u-1",
      email: "alice@example.com",
    });

    await expect(
      service.register({
        email: "alice@example.com",
        password: "Password123",
        firstName: "Alice",
        lastName: "Dupont",
      }),
    ).rejects.toThrow(ConflictException);

    await expect(
      service.register({
        password: "Password123",
        firstName: "Alice",
        lastName: "Dupont",
      } as any),
    ).rejects.toThrow(BadRequestException);

    prisma.user.findUnique.mockResolvedValue(null);
    prisma.user.create.mockResolvedValue({
      id: "u-2",
      email: "new@example.com",
      phone: null,
      passwordHash: "hashed-password",
      firstName: "Alice",
      lastName: "Dupont",
      status: UserStatus.PENDING_VERIFICATION,
      consentMarketing: false,
      consentWhatsapp: false,
    });

    const result = await service.register({
      email: "new@example.com",
      password: "Password123",
      firstName: "Alice",
      lastName: "Dupont",
    });

    expect(prisma.userRoleAssignment.createMany).toHaveBeenCalledWith({
      data: [{ userId: "u-2", role: ExternalRole.CLIENT }],
    });
    expect(result).not.toHaveProperty("passwordHash");
    expect(result.verificationRequired).toBe(true);
  });

  it("verifies a valid email code and activates the user", async () => {
    const codeHash = await argon2.hash("123456");
    prisma.user.findUnique.mockResolvedValue({
      id: "u-1",
      email: "alice@example.com",
      status: UserStatus.PENDING_VERIFICATION,
      emailVerificationCodeHash: codeHash,
      emailVerificationCodeExpiresAt: new Date(Date.now() + 60_000),
      emailVerificationAttempts: 0,
    });
    prisma.user.updateMany.mockResolvedValue({ count: 1 });

    await expect(
      service.verifyEmail({ email: "Alice@Example.com", code: "123456" }),
    ).resolves.toMatchObject({ verified: true });

    expect(prisma.user.updateMany).toHaveBeenCalledWith({
      where: expect.objectContaining({
        id: "u-1",
        status: UserStatus.PENDING_VERIFICATION,
      }),
      data: expect.objectContaining({
        status: UserStatus.ACTIVE,
        emailVerifiedAt: expect.any(Date),
        emailVerificationCodeHash: null,
      }),
    });
  });

  it("rejects login until the email is verified", async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: "u-1",
      email: "alice@example.com",
      passwordHash: await argon2.hash("Password123"),
      status: UserStatus.PENDING_VERIFICATION,
      roles: [],
    });

    await expect(
      service.login({ email: "alice@example.com", password: "Password123" }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ code: "EMAIL_NOT_VERIFIED" }),
    });

    await expect(
      service.login({ email: "alice@example.com", password: "WrongPassword1" }),
    ).rejects.toThrow("Invalid credentials");
  });

  it("validateUser rejects wrong password and suspended users", async () => {
    const hashed = await argon2.hash("Password123");

    prisma.user.findUnique.mockResolvedValue({
      id: "u-1",
      email: "alice@example.com",
      phone: null,
      passwordHash: hashed,
      status: UserStatus.ACTIVE,
    });

    await expect(
      service.validateUser("alice@example.com", "Wrong123"),
    ).rejects.toThrow(UnauthorizedException);

    prisma.user.findUnique.mockResolvedValue({
      id: "u-2",
      email: "suspended@example.com",
      phone: null,
      passwordHash: hashed,
      status: UserStatus.SUSPENDED,
    });

    await expect(
      service.validateUser("suspended@example.com", "Password123"),
    ).rejects.toThrow(UnauthorizedException);
  });

  it("login returns tokens and creates a Session", async () => {
    const hashed = await argon2.hash("Password123");

    prisma.user.findUnique.mockResolvedValue({
      id: "u-1",
      email: "alice@example.com",
      phone: null,
      passwordHash: hashed,
      status: UserStatus.ACTIVE,
      firstName: "Alice",
      lastName: "Dupont",
      internalRole: null,
      roles: [{ role: ExternalRole.OWNER }],
    });

    prisma.session.create.mockResolvedValue({ id: "s-1" });

    const result = await service.login(
      {
        email: "alice@example.com",
        password: "Password123",
      },
      { ipAddress: "203.0.113.10", userAgent: "Test Browser" },
    );

    expect(result.accessToken).toBe("access-token");
    expect(result.refreshToken).toBe("refresh-token");
    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { email: "alice@example.com" },
      include: { roles: true },
    });
    expect(accessJwtService.sign).toHaveBeenCalledWith({
      sub: "u-1",
      roles: [ExternalRole.OWNER],
      internalRole: null,
      type: "access",
    });
    expect(prisma.session.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: "u-1",
          ipAddress: "203.0.113.10",
          userAgent: "Test Browser",
        }),
      }),
    );
  });

  it("refresh rejects expired or revoked refresh tokens and rotates the session", async () => {
    const oldHash = await argon2.hash("refresh-token");

    refreshJwtService.verify.mockImplementation((token: string) => {
      if (token === "expired-refresh") {
        throw new Error("jwt expired");
      }
      return { sub: "u-1", type: "refresh" };
    });

    await expect(service.refresh("expired-refresh")).rejects.toThrow(
      UnauthorizedException,
    );

    prisma.session.findMany.mockResolvedValue([
      {
        id: "s-1",
        userId: "u-1",
        refreshToken: oldHash,
        revokedAt: null,
      },
    ]);

    prisma.session.updateMany.mockResolvedValue({ count: 1 });
    prisma.session.create.mockResolvedValue({ id: "s-2" });
    prisma.user.findUnique.mockResolvedValue({
      id: "u-1",
      email: "alice@example.com",
      phone: null,
      passwordHash: "hash",
      firstName: "Alice",
      lastName: "Dupont",
      preferredLanguage: "fr",
      preferredCurrency: "USD",
      status: UserStatus.ACTIVE,
      isInternal: false,
      internalRole: null,
      mfaEnabled: false,
      lastLoginAt: null,
      consentMarketing: false,
      consentWhatsapp: false,
      createdAt: new Date(),
      updatedAt: new Date(),
      deletedAt: null,
      roles: [{ role: ExternalRole.OWNER }],
    });

    const result = await service.refresh("refresh-token", {
      ipAddress: "198.51.100.20",
      userAgent: "Refreshed Browser",
    });

    expect(result.accessToken).toBe("access-token");
    expect(result.refreshToken).toBe("refresh-token");
    expect(accessJwtService.sign).toHaveBeenCalledWith({
      sub: "u-1",
      roles: [ExternalRole.OWNER],
      internalRole: null,
      type: "access",
    });
    expect(prisma.session.updateMany).toHaveBeenCalledWith({
      where: { id: "s-1", revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
    expect(prisma.session.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: "u-1",
          ipAddress: "198.51.100.20",
          userAgent: "Refreshed Browser",
        }),
      }),
    );
  });

  it("refresh revokes all active sessions when a revoked token is reused", async () => {
    refreshJwtService.verify.mockReturnValue({ sub: "u-1", type: "refresh" });
    prisma.session.findMany.mockResolvedValue([
      {
        id: "revoked-session",
        userId: "u-1",
        refreshToken: await argon2.hash("reused-token"),
        revokedAt: new Date(Date.now() - 60_000),
      },
    ]);

    await expect(service.refresh("reused-token")).rejects.toThrow(
      "Refresh token reuse detected",
    );

    expect(prisma.session.updateMany).toHaveBeenCalledWith({
      where: { userId: "u-1", revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
  });

  it("does not revoke all sessions for a concurrent refresh race", async () => {
    refreshJwtService.verify.mockReturnValue({ sub: "u-1", type: "refresh" });
    prisma.session.findMany.mockResolvedValue([
      {
        id: "recently-rotated-session",
        userId: "u-1",
        refreshToken: await argon2.hash("recent-token"),
        revokedAt: new Date(),
      },
    ]);

    await expect(service.refresh("recent-token")).rejects.toMatchObject({
      response: expect.objectContaining({ code: "REFRESH_TOKEN_ROTATED" }),
    });

    expect(prisma.session.updateMany).not.toHaveBeenCalledWith({
      where: { userId: "u-1", revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
  });

  it("logout revokes the matching session", async () => {
    const hashed = await argon2.hash("refresh-token");

    refreshJwtService.verify.mockReturnValue({ sub: "u-1", type: "refresh" });
    prisma.session.findMany.mockResolvedValue([
      {
        id: "s-1",
        userId: "u-1",
        refreshToken: hashed,
        revokedAt: null,
      },
    ]);

    await service.logout("refresh-token");

    expect(prisma.session.update).toHaveBeenCalledWith({
      where: { id: "s-1" },
      data: { revokedAt: expect.any(Date) },
    });
  });
});
