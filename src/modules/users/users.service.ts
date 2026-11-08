import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import {
  Currency,
  ExternalRole,
  UserStatus,
  VerificationStatus,
} from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import * as argon2 from "argon2";
import { redactRelatedPropertyPrice } from "../properties/property-pricing";
import {
  ImageFile,
  R2StorageService,
} from "../../common/storage/r2-storage.service";

function normalizeUserRoles(user: any) {
  const roles = Array.isArray(user.roles)
    ? user.roles.map((role: any) =>
        role && typeof role === "object" ? role.role : role,
      )
    : [];
  const hasVerifiedProperty = Boolean(user.ownerProfile?.properties?.length);
  return roles.filter(
    (role: ExternalRole) => role !== ExternalRole.OWNER || hasVerifiedProperty,
  );
}

function sanitizeUser(user: any) {
  delete user.passwordHash;
  delete user.emailVerificationCodeHash;
  delete user.emailVerificationCodeExpiresAt;
  delete user.emailVerificationCodeSentAt;
  delete user.emailVerificationAttempts;
  return {
    ...user,
    roles: normalizeUserRoles(user),
  };
}

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage?: R2StorageService,
  ) {}

  async findById(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      include: {
        roles: true,
        agentProfile: {
          select: {
            id: true,
            agencyId: true,
            photoUrl: true,
            verificationStatus: true,
            agency: {
              select: { id: true, name: true, partnershipStatus: true },
            },
          },
        },
        ownerProfile: {
          include: {
            properties: {
              where: { isVerified: true },
              select: { id: true },
              take: 1,
            },
          },
        },
      },
    });

    if (!user) {
      throw new NotFoundException("User not found");
    }

    return sanitizeUser(user);
  }

  async updateProfile(
    id: string,
    dto: {
      firstName?: string;
      lastName?: string;
      phone?: string;
      preferredLanguage?: string;
      preferredCurrency?: Currency;
      consentMarketing?: boolean;
      consentWhatsapp?: boolean;
    },
  ) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) {
      throw new NotFoundException("User not found");
    }

    const allowedData: any = {};
    if (dto.firstName !== undefined) allowedData.firstName = dto.firstName;
    if (dto.lastName !== undefined) allowedData.lastName = dto.lastName;
    if (dto.phone !== undefined) {
      const existingPhone = await this.prisma.user.findFirst({
        where: { phone: dto.phone, id: { not: id } },
      });
      if (existingPhone) throw new ConflictException("Phone already in use");
      allowedData.phone = dto.phone;
    }
    if (dto.preferredLanguage !== undefined)
      allowedData.preferredLanguage = dto.preferredLanguage;
    if (dto.preferredCurrency !== undefined)
      allowedData.preferredCurrency = dto.preferredCurrency;
    if (dto.consentMarketing !== undefined)
      allowedData.consentMarketing = dto.consentMarketing;
    if (dto.consentWhatsapp !== undefined)
      allowedData.consentWhatsapp = dto.consentWhatsapp;

    const updated = await this.prisma.user.update({
      where: { id },
      data: allowedData,
      include: {
        roles: true,
        ownerProfile: {
          include: {
            properties: {
              where: { isVerified: true },
              select: { id: true },
              take: 1,
            },
          },
        },
      },
    });

    return sanitizeUser(updated);
  }

  async uploadAgentPhoto(id: string, file: ImageFile) {
    if (!this.storage) {
      throw new ServiceUnavailableException(
        "Cloudflare R2 image storage is not configured",
      );
    }
    const profile = await this.prisma.agentProfile.findUnique({
      where: { userId: id },
      select: { id: true, photoUrl: true },
    });
    if (!profile) throw new NotFoundException("Agent profile not found");

    const uploaded = await this.storage.uploadAgentPhoto(profile.id, file);
    try {
      const updated = await this.prisma.agentProfile.update({
        where: { id: profile.id },
        data: { photoUrl: uploaded.url },
        select: { id: true, photoUrl: true },
      });
      if (profile.photoUrl) {
        await this.storage
          .deleteImageByUrl(profile.photoUrl)
          .catch(() => undefined);
      }
      return updated;
    } catch (error) {
      await this.storage.deleteImageByUrl(uploaded.url).catch(() => undefined);
      throw error;
    }
  }

  async removeAgentPhoto(id: string) {
    const profile = await this.prisma.agentProfile.findUnique({
      where: { userId: id },
      select: { id: true, photoUrl: true },
    });
    if (!profile) throw new NotFoundException("Agent profile not found");
    const updated = await this.prisma.agentProfile.update({
      where: { id: profile.id },
      data: { photoUrl: null },
      select: { id: true, photoUrl: true },
    });
    if (profile.photoUrl && this.storage) {
      await this.storage
        .deleteImageByUrl(profile.photoUrl)
        .catch(() => undefined);
    }
    return updated;
  }

  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
  ) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException("User not found");

    const valid = await argon2
      .verify(user.passwordHash, currentPassword)
      .catch(() => false);
    if (!valid) throw new BadRequestException("Current password is incorrect");

    const passwordHash = await argon2.hash(newPassword);
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: { passwordHash },
      }),
      this.prisma.session.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);

    return { success: true };
  }

  async exportPersonalData(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        roles: true,
        favorites: { include: { property: true } },
        appointments: { include: { property: true } },
        conversationParts: {
          include: {
            conversation: {
              include: { messages: true },
            },
          },
        },
        notifications: true,
        notificationPreference: true,
      },
    });
    if (!user) throw new NotFoundException("User not found");

    const {
      passwordHash: _passwordHash,
      emailVerificationCodeHash: _emailVerificationCodeHash,
      emailVerificationCodeExpiresAt: _emailVerificationCodeExpiresAt,
      emailVerificationCodeSentAt: _emailVerificationCodeSentAt,
      emailVerificationAttempts: _emailVerificationAttempts,
      ...safeUser
    } = user;
    return {
      exportedAt: new Date().toISOString(),
      user: {
        ...safeUser,
        favorites: safeUser.favorites.map(redactRelatedPropertyPrice),
        appointments: safeUser.appointments.map(redactRelatedPropertyPrice),
      },
    };
  }

  async createOwnerProfile(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { ownerProfile: true },
    });

    if (!user) {
      throw new NotFoundException("User not found");
    }

    const ownerProfile =
      user.ownerProfile ??
      (await this.prisma.ownerProfile.create({
        data: { userId },
      }));

    return ownerProfile;
  }

  async submitAgentRequest(
    userId: string,
    dto: { specialties?: string[]; languages?: string[] },
  ) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { agentProfile: true },
    });

    if (!user) {
      throw new NotFoundException("User not found");
    }

    if (user.agentProfile) {
      return user.agentProfile;
    }

    return this.prisma.agentProfile.create({
      data: {
        userId,
        specialties: dto.specialties ?? [],
        languages: dto.languages ?? [],
        verificationStatus: VerificationStatus.PENDING,
      },
    });
  }

  async submitPromoterRequest(
    userId: string,
    request:
      | string
      | {
          companyName: string;
          legalRepresentative?: string;
          registrationNumber?: string;
          taxNumber?: string;
          phone?: string;
          email?: string;
          address?: string;
          city?: string;
          website?: string;
          activityDescription?: string;
        },
  ) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { promoterProfile: true },
    });

    if (!user) {
      throw new NotFoundException("User not found");
    }

    if (user.promoterProfile) {
      return user.promoterProfile;
    }

    const companyName =
      typeof request === "string" ? request : request.companyName;
    const data: Record<string, unknown> = {
      userId,
      companyName,
      verificationStatus: VerificationStatus.PENDING,
    };

    if (typeof request !== "string") {
      for (const field of [
        "legalRepresentative",
        "registrationNumber",
        "taxNumber",
        "phone",
        "email",
        "address",
        "city",
        "website",
        "activityDescription",
      ] as const) {
        if (request[field] !== undefined) data[field] = request[field];
      }
    }

    return this.prisma.promoter.create({ data: data as any });
  }

  async submitCommissionnaireRequest(
    userId: string,
    dto: {
      organizationName?: string;
      phone: string;
      email: string;
      city: string;
      zones: string;
      experience: string;
      website?: string;
      motivation: string;
      termsAccepted: boolean;
    },
  ) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { commissionnaireProfile: true },
    });
    if (!user) throw new NotFoundException("User not found");
    if (!dto.termsAccepted) {
      throw new BadRequestException("Terms acceptance is required");
    }
    if (user.commissionnaireProfile) return user.commissionnaireProfile;

    return this.prisma.commissionnaire.create({
      data: {
        userId,
        organizationName: dto.organizationName,
        phone: dto.phone,
        email: dto.email,
        city: dto.city,
        zones: dto.zones,
        experience: dto.experience,
        website: dto.website,
        motivation: dto.motivation,
        termsAccepted: dto.termsAccepted,
        verificationStatus: VerificationStatus.PENDING,
      },
    });
  }

  async assignRole(targetUserId: string, role: ExternalRole) {
    const user = await this.prisma.user.findUnique({
      where: { id: targetUserId },
      include: {
        ownerProfile: true,
        agentProfile: true,
        promoterProfile: true,
      },
    });

    if (!user) {
      throw new NotFoundException("User not found");
    }

    if (role === ExternalRole.OWNER) {
      const verifiedProperty = await this.prisma.property.findFirst({
        where: { owner: { userId: targetUserId }, isVerified: true },
        select: { id: true },
      });
      if (!verifiedProperty) {
        throw new ForbiddenException(
          "User must have a verified property before receiving OWNER role",
        );
      }
    }

    if (role === ExternalRole.AGENT && !user.agentProfile) {
      throw new ForbiddenException(
        "User must submit an agent request before approval",
      );
    }

    if (role === ExternalRole.PROMOTER && !user.promoterProfile) {
      throw new ForbiddenException(
        "User must submit a promoter request before approval",
      );
    }

    const existing = await this.prisma.userRoleAssignment.findUnique({
      where: { userId_role: { userId: targetUserId, role } },
    });

    if (existing) {
      throw new ConflictException(`Role ${role} already assigned to user`);
    }

    await this.prisma.userRoleAssignment.create({
      data: { userId: targetUserId, role },
    });

    if (role === ExternalRole.AGENT) {
      await this.prisma.agentProfile.update({
        where: { userId: targetUserId },
        data: { verificationStatus: VerificationStatus.VERIFIED },
      });
    }

    if (role === ExternalRole.PROMOTER) {
      await this.prisma.promoter.update({
        where: { userId: targetUserId },
        data: { verificationStatus: VerificationStatus.VERIFIED },
      });
    }

    return this.findById(targetUserId);
  }

  async removeRole(userId: string, role: ExternalRole) {
    await this.prisma.userRoleAssignment.deleteMany({
      where: { userId, role },
    });

    return this.findById(userId);
  }

  async softDelete(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException("User not found");
    }

    const anonymizedEmail = `deleted-${userId}@deleted.local`;
    const anonymizedPhone = `0000000000-${userId}`;

    const deleted = await this.prisma.user.update({
      where: { id: userId },
      data: {
        status: UserStatus.DELETED,
        deletedAt: new Date(),
        email: anonymizedEmail,
        phone: anonymizedPhone,
      },
      include: { roles: true },
    });

    return sanitizeUser(deleted);
  }
}
