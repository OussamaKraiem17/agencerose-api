import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import {
  AgencyInvitationStatus,
  AgencyMemberRole,
  AgencyMemberStatus,
  ExternalRole,
  Prisma,
  PropertyStatus,
} from "@prisma/client";
import { randomUUID } from "crypto";
import { PrismaService } from "../../prisma/prisma.service";
import { AgencyInvitationEmailService } from "./agency-invitation-email.service";
import { UpdateAgencyDto } from "./dto/update-agency.dto";
import {
  AgencyPropertiesQueryDto,
  ArchivePropertyDto,
  CreateAgencyInvitationDto,
  SchedulePublicationDto,
  UpdateAgencyMemberRoleDto,
  UpdateAgencyMemberStatusDto,
} from "./dto/agency-team.dto";
import {
  CreateAgencyLocationDto,
  UpdateAgencyLocationDto,
  UpdateAgencyLogoDto,
} from "./dto/agency-profile.dto";
import { ImageFile, R2StorageService } from "../../common/storage/r2-storage.service";

function slugify(value: string) {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

@Injectable()
export class AgenciesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly invitationEmail: AgencyInvitationEmailService,
    private readonly storage?: R2StorageService,
  ) {}

  private async getMembership(userId: string) {
    const memberDelegate = (this.prisma as any).agencyMember;
    const [profile, member] = await Promise.all([
      this.prisma.agentProfile.findUnique({
        where: { userId },
        include: { agency: true },
      }),
      memberDelegate?.findFirst?.({
        where: { userId, status: AgencyMemberStatus.ACTIVE },
        include: { agency: true },
      }),
    ]);
    const agency = member?.agency ?? profile?.agency;
    if (!agency) throw new ForbiddenException("You do not belong to an agency");
    return { profile, member, agency };
  }

  private async requireManager(userId: string) {
    const membership = await this.getMembership(userId);
    if (
      !membership.member ||
      (membership.member.role !== AgencyMemberRole.ADMIN &&
        membership.member.role !== AgencyMemberRole.MANAGER)
    ) {
      throw new ForbiddenException(
        "Agency administrator or manager permission required",
      );
    }
    return membership;
  }

  private async getAgencyProperty(userId: string, propertyId: string) {
    const { agency } = await this.getMembership(userId);
    const property = await this.prisma.property.findFirst({
      where: { id: propertyId, agencyId: agency.id },
      include: { media: { orderBy: { order: "asc" } }, documents: true },
    });
    if (!property)
      throw new NotFoundException("Property not found in your agency");
    return { agency, property };
  }

  async findMine(userId: string) {
    const { agency } = await this.getMembership(userId);
    return { ...agency, slug: slugify(agency.name) };
  }

  async updateMine(userId: string, dto: UpdateAgencyDto) {
    const { agency } = await this.requireManager(userId);
    const updated = await this.prisma.agency.update({
      where: { id: agency.id },
      data: dto,
    });
    return { ...updated, slug: slugify(updated.name) };
  }

  async updateLogo(userId: string, dto: UpdateAgencyLogoDto) {
    return this.updateMine(userId, { logoUrl: dto.logoUrl });
  }

  async removeLogo(userId: string) {
    const { agency } = await this.requireManager(userId);
    const updated = await this.prisma.agency.update({
      where: { id: agency.id },
      data: { logoUrl: null },
    });
    if (agency.logoUrl && this.storage) {
      await this.storage.deleteImageByUrl(agency.logoUrl).catch(() => undefined);
    }
    return { ...updated, slug: slugify(updated.name) };
  }

  async uploadLogo(userId: string, file: ImageFile) {
    if (!this.storage) {
      throw new ServiceUnavailableException("Cloudflare R2 image storage is not configured");
    }
    const { agency } = await this.requireManager(userId);
    const uploaded = await this.storage.uploadAgencyLogo(agency.id, file);
    try {
      const updated = await this.prisma.agency.update({
        where: { id: agency.id },
        data: { logoUrl: uploaded.url },
      });
      if (agency.logoUrl) {
        await this.storage.deleteImageByUrl(agency.logoUrl).catch(() => undefined);
      }
      return { ...updated, slug: slugify(updated.name) };
    } catch (error) {
      await this.storage.deleteImageByUrl(uploaded.url).catch(() => undefined);
      throw error;
    }
  }

  async listLocations(userId: string) {
    const { agency } = await this.getMembership(userId);
    return this.prisma.agencyLocation.findMany({
      where: { agencyId: agency.id },
      orderBy: { createdAt: "asc" },
    });
  }

  async createLocation(userId: string, dto: CreateAgencyLocationDto) {
    const { agency } = await this.requireManager(userId);
    return this.prisma.agencyLocation.create({
      data: { ...dto, agencyId: agency.id },
    });
  }

  async updateLocation(
    userId: string,
    locationId: string,
    dto: UpdateAgencyLocationDto,
  ) {
    const { agency } = await this.requireManager(userId);
    const result = await this.prisma.agencyLocation.updateMany({
      where: { id: locationId, agencyId: agency.id },
      data: dto,
    });
    if (!result.count) throw new NotFoundException("Agency location not found");
    return this.prisma.agencyLocation.findUnique({ where: { id: locationId } });
  }

  async removeLocation(userId: string, locationId: string) {
    const { agency } = await this.requireManager(userId);
    const result = await this.prisma.agencyLocation.deleteMany({
      where: { id: locationId, agencyId: agency.id },
    });
    if (!result.count) throw new NotFoundException("Agency location not found");
    return { success: true };
  }

  async getContext(userId: string) {
    const { profile, member, agency } = await this.getMembership(userId);
    const monthStart = new Date();
    monthStart.setDate(1);
    monthStart.setHours(0, 0, 0, 0);
    const [user, memberCount, activeListings, monthlyLeads, subscription] =
      await Promise.all([
        this.prisma.user.findUnique({
          where: { id: userId },
          select: {
            id: true,
            email: true,
            phone: true,
            firstName: true,
            lastName: true,
          },
        }),
        (this.prisma as any).agencyMember?.count?.({
          where: { agencyId: agency.id, status: AgencyMemberStatus.ACTIVE },
        }) ??
          this.prisma.agentProfile.count({ where: { agencyId: agency.id } }),
        this.prisma.property.count({
          where: { agencyId: agency.id, status: PropertyStatus.PUBLISHED },
        }),
        this.prisma.lead.count({
          where: {
            agent: { agencyId: agency.id },
            createdAt: { gte: monthStart },
            isArchived: false,
          },
        }),
        this.prisma.subscription.findUnique({
          where: { agencyId: agency.id },
          include: { plan: true },
        }),
      ]);
    if (!user) throw new NotFoundException("User not found");
    const role = member?.role ?? AgencyMemberRole.AGENT;
    return {
      agency: { ...agency, slug: slugify(agency.name) },
      member: {
        id: member?.id ?? profile?.id,
        userId: user.id,
        name: `${user.firstName} ${user.lastName}`.trim(),
        email: user.email,
        phone: user.phone,
        role,
        verificationStatus: profile?.verificationStatus,
      },
      permissions:
        role === AgencyMemberRole.ADMIN
          ? [
              "agency:read",
              "agency:update",
              "team:manage",
              "properties:manage",
              "crm:read",
            ]
          : ["agency:read", "properties:manage", "crm:read"],
      subscription: subscription
        ? {
            id: subscription.id,
            plan: subscription.plan.name,
            status: subscription.status,
            startDate: subscription.startDate,
            endDate: subscription.endDate,
            renewalDate: subscription.renewalDate,
          }
        : null,
      quotas: {
        listings: {
          used: activeListings,
          limit: subscription?.plan.quotaListings ?? 0,
        },
        members: {
          used: memberCount,
          limit: subscription?.plan.quotaUsers ?? 0,
        },
        monthlyLeads: {
          used: monthlyLeads,
          limit: subscription?.plan.quotaLeadsMonth ?? 0,
        },
      },
    };
  }

  async getDashboard(userId: string, period = "30d") {
    const { agency } = await this.getMembership(userId);
    const days = Math.min(Math.max(Number.parseInt(period, 10) || 30, 1), 365);
    const since = new Date();
    since.setDate(since.getDate() - days);
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const todayEnd = new Date(todayStart);
    todayEnd.setDate(todayEnd.getDate() + 1);
    const leadWhere = {
      agent: { agencyId: agency.id },
      createdAt: { gte: since },
      isArchived: false,
    };
    const [
      published,
      leads,
      wonDeals,
      recentLeads,
      todayAppointments,
      lowQuality,
      subscription,
      memberCount,
    ] = await Promise.all([
      this.prisma.property.count({
        where: { agencyId: agency.id, status: PropertyStatus.PUBLISHED },
      }),
      this.prisma.lead.count({ where: leadWhere }),
      this.prisma.deal.count({
        where: {
          agent: { agencyId: agency.id },
          stage: "WON",
          createdAt: { gte: since },
        },
      }),
      this.prisma.lead.findMany({
        where: leadWhere,
        take: 5,
        orderBy: { createdAt: "desc" },
        include: {
          property: { select: { id: true, reference: true, title: true } },
          agent: {
            include: { user: { select: { firstName: true, lastName: true } } },
          },
        },
      }),
      this.prisma.appointment.findMany({
        where: {
          agent: { agencyId: agency.id },
          requestedSlot: { gte: todayStart, lt: todayEnd },
        },
        orderBy: { requestedSlot: "asc" },
        include: {
          property: { select: { id: true, reference: true, title: true } },
          agent: {
            include: { user: { select: { firstName: true, lastName: true } } },
          },
          client: { select: { firstName: true, lastName: true } },
        },
      }),
      this.prisma.property.findMany({
        where: {
          agencyId: agency.id,
          qualityScore: { lt: 60 },
          status: { not: PropertyStatus.ARCHIVED },
        },
        take: 5,
        orderBy: { qualityScore: "asc" },
        include: { media: { take: 1, orderBy: { order: "asc" } } },
      }),
      this.prisma.subscription.findUnique({
        where: { agencyId: agency.id },
        include: { plan: true },
      }),
      (this.prisma as any).agencyMember?.count?.({
        where: { agencyId: agency.id, status: AgencyMemberStatus.ACTIVE },
      }) ?? this.prisma.agentProfile.count({ where: { agencyId: agency.id } }),
    ]);
    return {
      period: `${days}d`,
      kpis: {
        activeListings: published,
        leads,
        conversionRate: leads
          ? Number(((wonDeals / leads) * 100).toFixed(1))
          : 0,
        quotas: {
          listings: {
            used: published,
            limit: subscription?.plan.quotaListings ?? 0,
          },
          members: {
            used: memberCount,
            limit: subscription?.plan.quotaUsers ?? 0,
          },
          monthlyLeads: {
            used: leads,
            limit: subscription?.plan.quotaLeadsMonth ?? 0,
          },
        },
      },
      recentLeads,
      todayAppointments,
      lowQualityProperties: lowQuality,
    };
  }

  async listMembers(userId: string) {
    const { agency } = await this.getMembership(userId);
    return this.prisma.agencyMember.findMany({
      where: { agencyId: agency.id },
      orderBy: { joinedAt: "asc" },
      include: {
        user: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            phone: true,
            status: true,
          },
        },
      },
    });
  }

  async inviteMember(userId: string, dto: CreateAgencyInvitationDto) {
    const { agency } = await this.requireManager(userId);
    const email = dto.email.toLowerCase().trim();
    const existingUser = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });
    if (
      existingUser &&
      (await this.prisma.agencyMember.findUnique({
        where: {
          agencyId_userId: { agencyId: agency.id, userId: existingUser.id },
        },
      }))
    )
      throw new ConflictException(
        "This user is already a member of the agency",
      );
    await this.prisma.agencyInvitation.updateMany({
      where: {
        agencyId: agency.id,
        email,
        status: AgencyInvitationStatus.PENDING,
      },
      data: { status: AgencyInvitationStatus.REVOKED },
    });
    const invitation = await this.prisma.agencyInvitation.create({
      data: {
        agencyId: agency.id,
        email,
        role: dto.role,
        token: randomUUID(),
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    });
    await this.invitationEmail.sendInvitation({
      email: invitation.email,
      agencyName: agency.name,
      role: invitation.role,
      token: invitation.token,
    });
    const { token: _token, ...safeInvitation } = invitation;
    return safeInvitation;
  }

  async listInvitations(userId: string) {
    const { agency } = await this.requireManager(userId);
    await this.prisma.agencyInvitation.updateMany({
      where: {
        agencyId: agency.id,
        status: AgencyInvitationStatus.PENDING,
        expiresAt: { lt: new Date() },
      },
      data: { status: AgencyInvitationStatus.EXPIRED },
    });
    const invitations = await this.prisma.agencyInvitation.findMany({
      where: { agencyId: agency.id },
      orderBy: { createdAt: "desc" },
    });
    return invitations.map(({ token: _token, ...invitation }) => invitation);
  }

  async resendInvitation(userId: string, invitationId: string) {
    const { agency } = await this.requireManager(userId);
    const invitation = await this.prisma.agencyInvitation.findFirst({
      where: { id: invitationId, agencyId: agency.id },
    });
    if (!invitation || invitation.status !== AgencyInvitationStatus.PENDING)
      throw new NotFoundException("Pending invitation not found");
    const updated = await this.prisma.agencyInvitation.update({
      where: { id: invitation.id },
      data: {
        token: randomUUID(),
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
      include: { agency: { select: { name: true } } },
    });
    await this.invitationEmail.sendInvitation({
      email: updated.email,
      agencyName: updated.agency.name,
      role: updated.role,
      token: updated.token,
    });
    const { token: _token, agency: _agency, ...safeInvitation } = updated;
    return safeInvitation;
  }

  async getInvitation(token: string) {
    const invitation = await this.prisma.agencyInvitation.findUnique({
      where: { token },
      include: { agency: { select: { id: true, name: true, logoUrl: true } } },
    });
    if (!invitation || invitation.status !== AgencyInvitationStatus.PENDING) {
      throw new NotFoundException("Pending invitation not found");
    }
    if (invitation.expiresAt <= new Date()) {
      await this.prisma.agencyInvitation.update({
        where: { id: invitation.id },
        data: { status: AgencyInvitationStatus.EXPIRED },
      });
      throw new BadRequestException("This invitation has expired");
    }
    return {
      email: invitation.email,
      role: invitation.role,
      expiresAt: invitation.expiresAt,
      agency: invitation.agency,
    };
  }

  async acceptInvitation(userId: string, token: string) {
    const invitation = await this.prisma.agencyInvitation.findUnique({
      where: { token },
      include: { agency: { select: { id: true, name: true } } },
    });
    if (!invitation || invitation.status !== AgencyInvitationStatus.PENDING) {
      throw new NotFoundException("Pending invitation not found");
    }
    if (invitation.expiresAt <= new Date()) {
      await this.prisma.agencyInvitation.update({
        where: { id: invitation.id },
        data: { status: AgencyInvitationStatus.EXPIRED },
      });
      throw new BadRequestException("This invitation has expired");
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true },
    });
    if (
      !user?.email ||
      user.email.toLowerCase() !== invitation.email.toLowerCase()
    ) {
      throw new ForbiddenException(
        "Sign in with the email address that received this invitation",
      );
    }
    const existingMembership = await this.prisma.agencyMember.findFirst({
      where: { userId },
    });
    if (
      existingMembership &&
      existingMembership.agencyId !== invitation.agencyId
    ) {
      throw new ConflictException(
        "This user already belongs to another agency",
      );
    }

    const membership = await this.prisma.$transaction(async (tx) => {
      const member =
        existingMembership ??
        (await tx.agencyMember.create({
          data: {
            agencyId: invitation.agencyId,
            userId,
            role: invitation.role,
            status: AgencyMemberStatus.ACTIVE,
          },
        }));
      await tx.agentProfile.upsert({
        where: { userId },
        create: { userId, agencyId: invitation.agencyId, specialties: [] },
        update: { agencyId: invitation.agencyId },
      });
      await tx.userRoleAssignment.upsert({
        where: { userId_role: { userId, role: ExternalRole.AGENT } },
        create: { userId, role: ExternalRole.AGENT },
        update: {},
      });
      await tx.agencyInvitation.update({
        where: { id: invitation.id },
        data: {
          status: AgencyInvitationStatus.ACCEPTED,
          acceptedAt: new Date(),
        },
      });
      return member;
    });

    return { membership, agency: invitation.agency };
  }

  async revokeInvitation(userId: string, invitationId: string) {
    const { agency } = await this.requireManager(userId);
    const result = await this.prisma.agencyInvitation.updateMany({
      where: {
        id: invitationId,
        agencyId: agency.id,
        status: AgencyInvitationStatus.PENDING,
      },
      data: { status: AgencyInvitationStatus.REVOKED },
    });
    if (!result.count)
      throw new NotFoundException("Pending invitation not found");
    return { success: true };
  }

  async updateMemberRole(
    userId: string,
    memberId: string,
    dto: UpdateAgencyMemberRoleDto,
  ) {
    const { agency, member: actor } = await this.requireManager(userId);
    const target = await this.prisma.agencyMember.findFirst({
      where: { id: memberId, agencyId: agency.id },
    });
    if (!target) throw new NotFoundException("Agency member not found");
    if (
      target.role === AgencyMemberRole.ADMIN &&
      dto.role !== AgencyMemberRole.ADMIN &&
      actor?.id === target.id
    )
      throw new BadRequestException(
        "You cannot remove your own administrator role",
      );
    return this.prisma.agencyMember.update({
      where: { id: target.id },
      data: { role: dto.role },
    });
  }

  async updateMemberStatus(
    userId: string,
    memberId: string,
    dto: UpdateAgencyMemberStatusDto,
  ) {
    const { agency, member: actor } = await this.requireManager(userId);
    if (actor?.id === memberId && dto.status === AgencyMemberStatus.SUSPENDED)
      throw new BadRequestException("You cannot suspend yourself");
    const result = await this.prisma.agencyMember.updateMany({
      where: { id: memberId, agencyId: agency.id },
      data: { status: dto.status },
    });
    if (!result.count) throw new NotFoundException("Agency member not found");
    return this.prisma.agencyMember.findUnique({ where: { id: memberId } });
  }

  async removeMember(userId: string, memberId: string) {
    const { agency, member: actor } = await this.requireManager(userId);
    if (actor?.id === memberId)
      throw new BadRequestException("You cannot remove yourself");
    const result = await this.prisma.agencyMember.deleteMany({
      where: { id: memberId, agencyId: agency.id },
    });
    if (!result.count) throw new NotFoundException("Agency member not found");
    return { success: true };
  }

  async listProperties(userId: string, dto: AgencyPropertiesQueryDto) {
    const { agency } = await this.getMembership(userId);
    const page = dto.page ?? 1;
    const limit = dto.limit ?? 20;
    const where: Prisma.PropertyWhereInput = {
      agencyId: agency.id,
      status: dto.status,
      agentId: dto.agentId,
    };
    if (dto.minQualityScore !== undefined || dto.maxQualityScore !== undefined)
      where.qualityScore = {
        gte: dto.minQualityScore,
        lte: dto.maxQualityScore,
      };
    if (dto.duplicate !== undefined)
      where.duplicateOfId = dto.duplicate ? { not: null } : null;
    const [items, total] = await Promise.all([
      this.prisma.property.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { updatedAt: "desc" },
        include: {
          media: { take: 1, orderBy: { order: "asc" } },
          agent: {
            include: { user: { select: { firstName: true, lastName: true } } },
          },
          _count: { select: { favorites: true, leads: true } },
        },
      }),
      this.prisma.property.count({ where }),
    ]);
    return { items, total, page, limit };
  }

  async duplicateProperty(userId: string, propertyId: string) {
    const { agency, property } = await this.getAgencyProperty(
      userId,
      propertyId,
    );
    const reference = `${property.reference}-COPY-${Date.now().toString().slice(-6)}`;
    return this.prisma.property.create({
      data: {
        reference,
        title: `${property.title} (copie)`,
        description: property.description,
        type: property.type,
        transactionType: property.transactionType,
        status: PropertyStatus.DRAFT,
        price: property.price,
          priceType: property.priceType,
          priceMin: property.priceMin,
          priceMax: property.priceMax,
        currency: property.currency,
        pricePeriod: property.pricePeriod,
        negotiable: property.negotiable,
        virtualTour: property.virtualTour,
        availableImmediately: property.availableImmediately,
        hidePrice: property.hidePrice,
        energyClass: property.energyClass,
        gesClass: property.gesClass,
        surfaceArea: property.surfaceArea,
        landArea: property.landArea,
        bedrooms: property.bedrooms,
        bathrooms: property.bathrooms,
        yearBuilt: property.yearBuilt,
        condition: property.condition,
        amenities: property.amenities,
        province: property.province,
        city: property.city,
        commune: property.commune,
        neighborhood: property.neighborhood,
        avenue: property.avenue,
        landmark: property.landmark,
        latitude: property.latitude,
        longitude: property.longitude,
        exactLocationConsent: property.exactLocationConsent,
        agencyId: agency.id,
        agentId: property.agentId,
        qualityScore: property.qualityScore,
        media: {
          create: property.media.map(({ type, url, order }) => ({
            type,
            url,
            order,
          })),
        },
        documents: {
          create: property.documents.map(({ type, name, url, isPrivate }) => ({
            type,
            name,
            url,
            isPrivate,
          })),
        },
      },
    });
  }

  async archiveProperty(
    userId: string,
    propertyId: string,
    dto: ArchivePropertyDto,
  ) {
    const { property } = await this.getAgencyProperty(userId, propertyId);
    const updated = await this.prisma.property.update({
      where: { id: property.id },
      data: {
        status: PropertyStatus.ARCHIVED,
        withdrawnAt: new Date(),
        withdrawalReason: dto.reason,
      },
    });
    await this.prisma.propertyStatusHistory.create({
      data: {
        propertyId: property.id,
        fromStatus: property.status,
        toStatus: PropertyStatus.ARCHIVED,
        reason: dto.reason,
        changedById: userId,
      },
    });
    return updated;
  }

  async deleteProperty(userId: string, propertyId: string) {
    const { property } = await this.getAgencyProperty(userId, propertyId);

    // Suppression logique : les relations CRM, visites et historiques sont conservées.
    await this.prisma.property.update({
      where: { id: property.id },
      data: {
        status: PropertyStatus.ARCHIVED,
        withdrawnAt: new Date(),
        withdrawalReason: "Supprimée depuis l'espace agence",
      },
    });

    return { deleted: true, id: property.id };
  }

  async schedulePublication(
    userId: string,
    propertyId: string,
    dto: SchedulePublicationDto,
  ) {
    const { property } = await this.getAgencyProperty(userId, propertyId);
    const publishAt = new Date(dto.publishAt);
    if (Number.isNaN(publishAt.getTime()) || publishAt <= new Date())
      throw new BadRequestException("publishAt must be a future ISO date");
    if (
      property.status !== PropertyStatus.APPROVED &&
      property.status !== PropertyStatus.PUBLISHED
    )
      throw new BadRequestException(
        "Only approved properties can be scheduled",
      );
    return this.prisma.property.update({
      where: { id: property.id },
      data: { scheduledPublicationAt: publishAt },
    });
  }

  async getQualityReport(userId: string, propertyId: string) {
    const { property } = await this.getAgencyProperty(userId, propertyId);
    const missing = [
      !property.description && "description",
      !property.city && "city",
      !property.commune && "commune",
      property.media.filter((m) => m.type === "PHOTO").length < 3 &&
        "at least 3 photos",
      !property.bedrooms && property.type !== "LAND" && "bedrooms",
      !property.surfaceArea && !property.landArea && "surface area",
    ].filter(Boolean);
    return {
      propertyId: property.id,
      score: property.qualityScore ?? 0,
      complete: missing.length === 0,
      missing,
    };
  }

  async moderationHistory(userId: string) {
    const { agency } = await this.getMembership(userId);
    return this.prisma.propertyStatusHistory.findMany({
      where: { property: { agencyId: agency.id } },
      orderBy: { changedAt: "desc" },
      include: {
        property: { select: { id: true, reference: true, title: true } },
      },
    });
  }

  async propertyDuplicates(userId: string) {
    const { agency } = await this.getMembership(userId);
    return this.prisma.property.findMany({
      where: { agencyId: agency.id, duplicateOfId: { not: null } },
      orderBy: { updatedAt: "desc" },
      include: { media: { take: 1, orderBy: { order: "asc" } } },
    });
  }

  async resolveDuplicate(
    userId: string,
    propertyId: string,
    duplicateId: string,
  ) {
    const { agency } = await this.getMembership(userId);
    const duplicate = await this.prisma.property.findFirst({
      where: {
        id: duplicateId,
        agencyId: agency.id,
        duplicateOfId: propertyId,
      },
    });
    if (!duplicate)
      throw new NotFoundException("Duplicate relationship not found");
    return this.prisma.property.update({
      where: { id: duplicate.id },
      data: { duplicateOfId: null },
    });
  }

  async findPublicBySlug(slug: string) {
    const agencies = await this.prisma.agency.findMany({
      where: { partnershipStatus: "ACCEPTED", verificationStatus: "VERIFIED" },
      select: {
        id: true,
        name: true,
        address: true,
        description: true,
        logoUrl: true,
        publicPhone: true,
        publicEmail: true,
        websiteUrl: true,
        zones: true,
        verificationStatus: true,
        locations: { orderBy: { createdAt: "asc" } },
        _count: { select: { properties: true, agents: true } },
      },
    });
    const agency = agencies.find((item) => slugify(item.name) === slug);
    if (!agency) throw new NotFoundException("Agency not found");
    return { ...agency, slug: slugify(agency.name) };
  }
}
