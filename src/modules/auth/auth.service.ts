import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { ExternalRole, Prisma, UserStatus } from "@prisma/client";
import { JwtService } from "@nestjs/jwt";
import { randomInt, randomUUID } from "crypto";
import { PrismaService } from "../../prisma/prisma.service";
import * as argon2 from "argon2";
import { ACCESS_JWT_SERVICE, REFRESH_JWT_SERVICE } from "./jwt.constants";
import { EmailVerificationEmailService } from "./email-verification-email.service";

export type AuthTokens = {
  accessToken: string;
  refreshToken: string;
};

export type SessionMetadata = {
  ipAddress?: string | null;
  userAgent?: string | null;
};

export const REFRESH_ROTATION_GRACE_MS = 10_000;
export const EMAIL_VERIFICATION_CODE_TTL_MINUTES = 10;
export const EMAIL_VERIFICATION_RESEND_COOLDOWN_MS = 60_000;
export const EMAIL_VERIFICATION_MAX_ATTEMPTS = 5;

const refreshAlreadyRotated = () =>
  new UnauthorizedException({
    statusCode: 401,
    code: "REFRESH_TOKEN_ROTATED",
    message: "Refresh token was already rotated",
  });

type UserWithRoles = Prisma.UserGetPayload<{
  include: { roles: true };
}>;

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(ACCESS_JWT_SERVICE)
    private readonly accessJwtService: JwtService,
    @Inject(REFRESH_JWT_SERVICE)
    private readonly refreshJwtService: JwtService,
    private readonly verificationEmail: EmailVerificationEmailService,
  ) {}

  private async createEmailVerificationCode() {
    const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
    const sentAt = new Date();
    const expiresAt = new Date(
      sentAt.getTime() + EMAIL_VERIFICATION_CODE_TTL_MINUTES * 60_000,
    );

    return {
      code,
      codeHash: await argon2.hash(code),
      sentAt,
      expiresAt,
    };
  }

  private buildAccessTokenPayload(user: UserWithRoles) {
    return {
      sub: user.id,
      roles: user.roles.map((entry) => entry.role),
      internalRole: user.internalRole ?? null,
      type: "access" as const,
    };
  }

  private ensureUserCanAuthenticate(
    user: UserWithRoles | null,
  ): asserts user is UserWithRoles {
    if (!user) {
      throw new UnauthorizedException("Invalid credentials");
    }

    if (
      user.status === UserStatus.SUSPENDED ||
      user.status === UserStatus.DELETED
    ) {
      throw new UnauthorizedException("User account is unavailable");
    }

    if (user.status === UserStatus.PENDING_VERIFICATION) {
      throw new UnauthorizedException({
        statusCode: 401,
        code: "EMAIL_NOT_VERIFIED",
        message: "Please verify your email before logging in",
      });
    }
  }

  private signRefreshToken(userId: string) {
    return this.refreshJwtService.sign({
      sub: userId,
      type: "refresh",
      jti: randomUUID(),
    });
  }

  private async revokeAllSessions(userId: string) {
    await this.prisma.session.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async register(dto: {
    email?: string;
    phone?: string;
    password: string;
    firstName: string;
    lastName: string;
    consentMarketing?: boolean;
    consentWhatsapp?: boolean;
  }) {
    const email = dto.email?.trim().toLowerCase();
    const hasEmail = !!email;
    const hasPhone = !!dto.phone;

    if (!hasEmail && !hasPhone) {
      throw new BadRequestException("Either email or phone is required");
    }

    if (email) {
      const existingByEmail = await this.prisma.user.findUnique({
        where: { email },
      });

      if (existingByEmail) {
        throw new ConflictException("Email already in use");
      }
    }

    if (dto.phone) {
      const existingByPhone = await this.prisma.user.findUnique({
        where: { phone: dto.phone },
      });

      if (existingByPhone) {
        throw new ConflictException("Phone already in use");
      }
    }

    const passwordHash = await argon2.hash(dto.password);
    const verification = email
      ? await this.createEmailVerificationCode()
      : null;
    const user = await this.prisma.$transaction(async (tx) => {
      const createdUser = await tx.user.create({
        data: {
          email: email ?? null,
          phone: dto.phone ?? null,
          passwordHash,
          firstName: dto.firstName,
          lastName: dto.lastName,
          status: email ? UserStatus.PENDING_VERIFICATION : UserStatus.ACTIVE,
          consentMarketing: dto.consentMarketing ?? false,
          consentWhatsapp: dto.consentWhatsapp ?? false,
          emailVerificationCodeHash: verification?.codeHash ?? null,
          emailVerificationCodeExpiresAt: verification?.expiresAt ?? null,
          emailVerificationCodeSentAt: verification?.sentAt ?? null,
          emailVerificationAttempts: 0,
        },
      });

      await tx.userRoleAssignment.createMany({
        data: [{ userId: createdUser.id, role: ExternalRole.CLIENT }],
      });

      return createdUser;
    });

    if (email && verification) {
      try {
        await this.verificationEmail.sendVerificationCode({
          email,
          firstName: dto.firstName,
          code: verification.code,
          expiresInMinutes: EMAIL_VERIFICATION_CODE_TTL_MINUTES,
        });
      } catch (error) {
        await this.prisma.user
          .delete({ where: { id: user.id } })
          .catch(() => undefined);
        throw error;
      }
    }

    return {
      id: user.id,
      email: user.email,
      phone: user.phone,
      firstName: user.firstName,
      lastName: user.lastName,
      status: user.status,
      verificationRequired: Boolean(email),
      verificationExpiresAt: verification?.expiresAt ?? null,
    };
  }

  async verifyEmail(dto: { email: string; code: string }) {
    const email = dto.email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({ where: { email } });

    if (!user || user.status !== UserStatus.PENDING_VERIFICATION) {
      throw new BadRequestException("Verification request is invalid");
    }

    if (
      !user.emailVerificationCodeHash ||
      !user.emailVerificationCodeExpiresAt ||
      user.emailVerificationCodeExpiresAt.getTime() <= Date.now()
    ) {
      throw new BadRequestException(
        "Verification code has expired. Request a new code",
      );
    }

    const codeMatches = await argon2
      .verify(user.emailVerificationCodeHash, dto.code)
      .catch(() => false);

    if (!codeMatches) {
      const attempts = (user.emailVerificationAttempts ?? 0) + 1;
      await this.prisma.user.update({
        where: { id: user.id },
        data:
          attempts >= EMAIL_VERIFICATION_MAX_ATTEMPTS
            ? {
                emailVerificationAttempts: attempts,
                emailVerificationCodeHash: null,
                emailVerificationCodeExpiresAt: null,
              }
            : { emailVerificationAttempts: attempts },
      });
      throw new BadRequestException(
        attempts >= EMAIL_VERIFICATION_MAX_ATTEMPTS
          ? "Too many invalid attempts. Request a new code"
          : "Verification code is invalid",
      );
    }

    const verifiedAt = new Date();
    const updated = await this.prisma.user.updateMany({
      where: {
        id: user.id,
        status: UserStatus.PENDING_VERIFICATION,
        emailVerificationCodeHash: user.emailVerificationCodeHash,
      },
      data: {
        status: UserStatus.ACTIVE,
        emailVerifiedAt: verifiedAt,
        emailVerificationCodeHash: null,
        emailVerificationCodeExpiresAt: null,
        emailVerificationCodeSentAt: null,
        emailVerificationAttempts: 0,
      },
    });

    if (updated.count !== 1) {
      throw new BadRequestException("Verification request is invalid");
    }

    return { verified: true, emailVerifiedAt: verifiedAt };
  }

  async resendVerificationCode(rawEmail: string) {
    const email = rawEmail.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({ where: { email } });

    if (
      !user ||
      user.status !== UserStatus.PENDING_VERIFICATION ||
      !user.email
    ) {
      throw new BadRequestException("Verification request is invalid");
    }

    if (
      user.emailVerificationCodeSentAt &&
      Date.now() - user.emailVerificationCodeSentAt.getTime() <
        EMAIL_VERIFICATION_RESEND_COOLDOWN_MS
    ) {
      throw new HttpException(
        "Please wait before requesting another verification code",
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const verification = await this.createEmailVerificationCode();
    await this.verificationEmail.sendVerificationCode({
      email: user.email,
      firstName: user.firstName,
      code: verification.code,
      expiresInMinutes: EMAIL_VERIFICATION_CODE_TTL_MINUTES,
    });
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        emailVerificationCodeHash: verification.codeHash,
        emailVerificationCodeExpiresAt: verification.expiresAt,
        emailVerificationCodeSentAt: verification.sentAt,
        emailVerificationAttempts: 0,
      },
    });

    return {
      sent: true,
      verificationExpiresAt: verification.expiresAt,
    };
  }

  async validateUser(identifier: string, password: string) {
    const user = await this.prisma.user.findUnique({
      where: identifier.includes("@")
        ? { email: identifier }
        : { phone: identifier },
      include: { roles: true },
    });

    if (
      !user ||
      user.status === UserStatus.SUSPENDED ||
      user.status === UserStatus.DELETED
    ) {
      this.ensureUserCanAuthenticate(user);
    }

    const valid = await argon2.verify(user.passwordHash, password);

    if (!valid) {
      throw new UnauthorizedException("Invalid credentials");
    }

    this.ensureUserCanAuthenticate(user);

    return user;
  }

  async login(
    dto: { email?: string; phone?: string; password: string },
    metadata: SessionMetadata = {},
  ) {
    const identifier = dto.email ?? dto.phone;

    if (!identifier) {
      throw new BadRequestException("Either email or phone is required");
    }

    const user = await this.validateUser(identifier, dto.password);

    const accessToken = this.accessJwtService.sign(
      this.buildAccessTokenPayload(user),
    );
    const refreshToken = this.signRefreshToken(user.id);

    const refreshTokenHash = await argon2.hash(refreshToken);

    await this.prisma.session.create({
      data: {
        userId: user.id,
        refreshToken: refreshTokenHash,
        userAgent: metadata.userAgent ?? null,
        ipAddress: metadata.ipAddress ?? null,
      },
    });

    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    return { accessToken, refreshToken } satisfies AuthTokens;
  }

  async refresh(
    refreshToken: string,
    metadata: SessionMetadata = {},
  ): Promise<AuthTokens> {
    let decoded: any;

    try {
      decoded = this.refreshJwtService.verify(refreshToken, {
        ignoreExpiration: false,
      });
    } catch {
      throw new UnauthorizedException("Refresh token is invalid or expired");
    }

    if (decoded.type !== "refresh" || !decoded.sub) {
      throw new UnauthorizedException("Refresh token is invalid");
    }

    const sessions = await this.prisma.session.findMany({
      where: { userId: decoded.sub },
    });

    let currentSession = null as any;

    for (const session of sessions) {
      const matches = await argon2
        .verify(session.refreshToken, refreshToken)
        .catch(() => false);
      if (matches) {
        currentSession = session;
        break;
      }
    }

    if (!currentSession) {
      throw new UnauthorizedException("Refresh token is revoked or invalid");
    }

    if (currentSession.revokedAt) {
      if (
        Date.now() - currentSession.revokedAt.getTime() <=
        REFRESH_ROTATION_GRACE_MS
      ) {
        throw refreshAlreadyRotated();
      }

      await this.revokeAllSessions(decoded.sub);
      throw new UnauthorizedException(
        "Refresh token reuse detected; all sessions were revoked",
      );
    }

    const user = await this.prisma.user.findUnique({
      where: { id: decoded.sub },
      include: { roles: true },
    });
    this.ensureUserCanAuthenticate(user);

    const newRefreshToken = this.signRefreshToken(decoded.sub);
    const newRefreshTokenHash = await argon2.hash(newRefreshToken);

    const rotated = await this.prisma.$transaction(async (tx) => {
      const revoked = await tx.session.updateMany({
        where: { id: currentSession.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });

      if (revoked.count !== 1) {
        return false;
      }

      await tx.session.create({
        data: {
          userId: decoded.sub,
          refreshToken: newRefreshTokenHash,
          userAgent: metadata.userAgent ?? null,
          ipAddress: metadata.ipAddress ?? null,
        },
      });

      return true;
    });

    if (!rotated) {
      throw refreshAlreadyRotated();
    }

    const accessToken = this.accessJwtService.sign(
      this.buildAccessTokenPayload(user),
    );

    return { accessToken, refreshToken: newRefreshToken };
  }

  async logout(refreshToken: string): Promise<void> {
    let decoded: any;

    try {
      decoded = this.refreshJwtService.verify(refreshToken, {
        ignoreExpiration: false,
      });
    } catch {
      throw new UnauthorizedException("Refresh token is invalid or expired");
    }

    if (decoded.type !== "refresh" || !decoded.sub) {
      throw new UnauthorizedException("Refresh token is invalid");
    }

    const sessions = await this.prisma.session.findMany({
      where: { userId: decoded.sub },
    });

    for (const session of sessions) {
      const matches = await argon2
        .verify(session.refreshToken, refreshToken)
        .catch(() => false);
      if (matches) {
        await this.prisma.session.update({
          where: { id: session.id },
          data: { revokedAt: new Date() },
        });
        return;
      }
    }

    throw new UnauthorizedException("Refresh token is invalid");
  }
}
