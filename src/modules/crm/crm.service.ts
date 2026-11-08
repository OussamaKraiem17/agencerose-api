import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import {
  AgencyContactType,
  AgencyMemberStatus,
  ExternalRole,
  LeadSource,
  Prisma,
  PropertyStatus,
  TaskStatus,
} from "@prisma/client";
import * as argon2 from "argon2";
import { PrismaService } from "../../prisma/prisma.service";
import { PropertiesService } from "../properties/properties.service";
import { CreateLeadDto } from "./dto/create-lead.dto";
import { ListLeadsDto } from "./dto/list-leads.dto";
import { UpdateLeadDto } from "./dto/update-lead.dto";
import {
  CreateAgencyContactDto,
  ListAgencyContactsDto,
  UpdateAgencyContactDto,
} from "./dto/agency-contact.dto";
import {
  CreateInternalCrmClientDto,
  ListInternalCrmClientsDto,
  UpdateInternalCrmClientDto,
} from "./dto/internal-crm-client.dto";
import {
  CreateInternalCrmNoteDto,
  ListInternalCrmNotesDto,
  UpdateInternalCrmNoteDto,
} from "./dto/internal-crm-note.dto";
import {
  CreateInternalCrmFollowUpDto,
  ListInternalCrmFollowUpsDto,
  UpdateInternalCrmFollowUpDto,
} from "./dto/internal-crm-follow-up.dto";
import {
  CreateAgencyDealDto,
  CreateAgencyTaskDto,
  CreateAgencyViewingDto,
  CreateAttendanceDto,
  CreateCommissionPaymentDto,
  ListOperationsDto,
  UpdateAgencyDealDto,
  UpdateAgencyTaskDto,
  UpdateAgencyViewingDto,
  UpsertCommissionDto,
} from "./dto/crm-operations.dto";
import { CrmModeratePropertyDto } from "./dto/crm-moderate-property.dto";
import { CreateInternalCrmOwnerDto } from "./dto/create-internal-crm-owner.dto";
import { CreatePropertyDto } from "../properties/dto/create-property.dto";
import { UpdatePropertyDto } from "../properties/dto/update-property.dto";
import { propertyPublicInclude } from "../properties/property-access";
import { CrmPropertiesQueryDto } from "./dto/crm-properties-query.dto";

const leadInclude = {
  property: {
    select: {
      id: true,
      reference: true,
      title: true,
      price: true,
      currency: true,
    },
  },
  agent: {
    include: {
      user: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          phone: true,
        },
      },
    },
  },
  notes: { orderBy: { createdAt: "desc" as const }, take: 5 },
};

const internalNoteInclude = {
  client: {
    select: {
      id: true,
      fullName: true,
      phone: true,
      email: true,
      priority: true,
      salesStage: true,
    },
  },
  property: {
    select: {
      id: true,
      reference: true,
      title: true,
      commune: true,
      city: true,
    },
  },
};

const internalFollowUpInclude = {
  client: {
    select: {
      id: true,
      fullName: true,
      phone: true,
      email: true,
      whatsapp: true,
      priority: true,
      urgency: true,
      salesStage: true,
      budgetMax: true,
      updatedAt: true,
    },
  },
  property: {
    select: {
      id: true,
      reference: true,
      title: true,
      commune: true,
      city: true,
    },
  },
};

export type InternalCrmAccess = {
  userId: string;
  canViewAll: boolean;
};

@Injectable()
export class CrmService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly propertiesService: PropertiesService,
  ) {}

  private optionalText(value?: string) {
    return value === undefined ? undefined : value.trim() || null;
  }

  private async createAutomatedFollowUp(
    clientId: string,
    createdById: string,
    input: {
      type: string;
      reason: string;
      dueAt: Date;
      propertyId?: string | null;
    },
  ) {
    const existing = await this.prisma.internalCrmFollowUp.findFirst({
      where: {
        clientId,
        type: input.type as any,
        reason: input.reason,
        status: { in: ["PENDING", "POSTPONED"] },
      },
      select: { id: true },
    });
    if (existing) return existing;
    return this.prisma.internalCrmFollowUp.create({
      data: {
        clientId,
        createdById,
        type: input.type as any,
        reason: input.reason,
        dueAt: input.dueAt,
        propertyId: input.propertyId ?? null,
      },
    });
  }

  private async automateClientStage(client: {
    id: string;
    createdById: string;
    salesStage: string | null;
    nextFollowUpAt: Date | null;
    propertyId?: string | null;
  }) {
    const now = new Date();
    const plusHours = (hours: number) =>
      new Date(now.getTime() + hours * 3_600_000);
    const stage = (client.salesStage ?? "").toLowerCase();
    if (stage === "nouveau")
      await this.createAutomatedFollowUp(client.id, client.createdById, {
        type: "CALL",
        reason: "Premier contact du nouveau lead",
        dueAt: plusHours(2),
        propertyId: client.propertyId,
      });
    if (stage.includes("besoin") && stage.includes("option"))
      await this.createAutomatedFollowUp(client.id, client.createdById, {
        type: "GENERAL_REMINDER",
        reason: "Proposer des biens correspondant au besoin",
        dueAt: plusHours(24),
        propertyId: client.propertyId,
      });
    if (stage.includes("option") && stage.includes("envoy"))
      await this.createAutomatedFollowUp(client.id, client.createdById, {
        type: "GENERAL_REMINDER",
        reason: "Relancer apres envoi des options",
        dueAt: plusHours(48),
        propertyId: client.propertyId,
      });
    if (stage.includes("visite") && stage.includes("plan"))
      await this.createAutomatedFollowUp(client.id, client.createdById, {
        type: "VISIT",
        reason: "Confirmer la visite planifiee",
        dueAt: client.nextFollowUpAt ?? plusHours(24),
        propertyId: client.propertyId,
      });
    if (stage.includes("visite") && stage.includes("faite"))
      await this.createAutomatedFollowUp(client.id, client.createdById, {
        type: "GENERAL_REMINDER",
        reason: "Relancer apres la visite",
        dueAt: plusHours(24),
        propertyId: client.propertyId,
      });
    if (stage.includes("paiement"))
      await this.createAutomatedFollowUp(client.id, client.createdById, {
        type: "PAYMENT_FOLLOW_UP",
        reason: "Suivre le paiement en attente",
        dueAt: plusHours(48),
        propertyId: client.propertyId,
      });
    if (client.nextFollowUpAt)
      await this.createAutomatedFollowUp(client.id, client.createdById, {
        type: "GENERAL_REMINDER",
        reason: "Prochaine action planifiee",
        dueAt: client.nextFollowUpAt,
        propertyId: client.propertyId,
      });
  }

  private actionPriority(
    client: {
      urgency: string | null;
      priority: string | null;
      budgetMax: Prisma.Decimal | null;
      updatedAt: Date;
    },
    dueAt: Date,
  ) {
    const now = Date.now();
    const urgency = (client.urgency ?? "").toLowerCase();
    const heat = (client.priority ?? "").toLowerCase();
    const urgencyScore = urgency.includes("imm")
      ? 30
      : urgency.includes("semaine")
        ? 23
        : urgency.includes("mois")
          ? 15
          : 7;
    const delayDays = Math.max(0, (now - dueAt.getTime()) / 86_400_000);
    const delayScore = Math.min(25, Math.round(delayDays * 5));
    const heatScore = heat.includes("chaud")
      ? 20
      : heat.includes("ti")
        ? 12
        : heat.includes("froid")
          ? 4
          : 8;
    const budget = Number(client.budgetMax ?? 0);
    const valueScore =
      budget >= 500_000
        ? 15
        : budget >= 150_000
          ? 12
          : budget >= 50_000
            ? 9
            : budget > 0
              ? 5
              : 2;
    const silenceDays = Math.max(
      0,
      (now - client.updatedAt.getTime()) / 86_400_000,
    );
    const silenceScore = Math.min(10, Math.floor(silenceDays / 2));
    return Math.min(
      100,
      urgencyScore + delayScore + heatScore + valueScore + silenceScore,
    );
  }

  async getInternalDashboard(access: InternalCrmAccess) {
    const now = new Date();
    const startToday = new Date(now);
    startToday.setHours(0, 0, 0, 0);
    const endToday = new Date(now);
    endToday.setHours(23, 59, 59, 999);
    const clientAccess: Prisma.InternalCrmClientWhereInput = {
      archivedAt: null,
      ...(!access.canViewAll ? { createdById: access.userId } : {}),
    };
    const followUpAccess: Prisma.InternalCrmFollowUpWhereInput = {
      client: { archivedAt: null },
      ...(!access.canViewAll ? { createdById: access.userId } : {}),
    };
    const moderationAccess: Prisma.PropertyWhereInput = {
      status: PropertyStatus.PENDING_VERIFICATION,
      ...(!access.canViewAll ? { moderationAssigneeId: access.userId } : {}),
    };
    const [clients, followUps, todayNotes, moderation, publishedProperties] =
      await Promise.all([
        this.prisma.internalCrmClient.findMany({
          where: clientAccess,
          orderBy: { updatedAt: "desc" },
        }),
        this.prisma.internalCrmFollowUp.findMany({
          where: {
            ...followUpAccess,
            status: { in: ["PENDING", "POSTPONED"] },
          },
          include: internalFollowUpInclude,
          orderBy: { dueAt: "asc" },
          take: 200,
        }),
        this.prisma.internalCrmNote.findMany({
          where: {
            client: clientAccess,
            occurredAt: { gte: startToday, lte: endToday },
          },
          include: internalNoteInclude,
          orderBy: { occurredAt: "desc" },
          take: 10,
        }),
        this.prisma.property.findMany({
          where: moderationAccess,
          orderBy: { createdAt: "asc" },
          select: {
            id: true,
            reference: true,
            title: true,
            createdAt: true,
            moderationAssigneeId: true,
          },
        }),
        this.prisma.property.count({
          where: { status: PropertyStatus.PUBLISHED },
        }),
      ]);
    const actions: any[] = followUps.map((followUp) => ({
      id: followUp.id,
      source: "FOLLOW_UP" as const,
      type: followUp.type,
      title: followUp.reason,
      client: followUp.client,
      property: followUp.property,
      dueAt: followUp.dueAt,
      overdue: followUp.dueAt < now,
      score: this.actionPriority(followUp.client as any, followUp.dueAt),
    }));
    moderation.forEach((property) => {
      const waitDays = Math.max(
        0,
        Math.floor((now.getTime() - property.createdAt.getTime()) / 86_400_000),
      );
      actions.push({
        id: property.id,
        source: "MODERATION",
        type: "PROPERTY_REVIEW",
        title: `Examiner ${property.reference} - ${property.title}`,
        client: null as any,
        property: {
          id: property.id,
          reference: property.reference,
          title: property.title,
          commune: null,
          city: null,
        } as any,
        dueAt: property.createdAt,
        overdue: waitDays >= 1,
        score: Math.min(100, 55 + waitDays * 10),
      });
    });
    actions.sort(
      (a, b) =>
        b.score - a.score ||
        new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime(),
    );
    const stages = new Map<string, number>();
    clients.forEach((client) => {
      const stage = client.salesStage || "Nouveau";
      stages.set(stage, (stages.get(stage) ?? 0) + 1);
    });
    const hotLeads = clients.filter((client) =>
      (client.priority ?? "").toLowerCase().includes("chaud"),
    ).length;
    const overdue = followUps.filter((item) => item.dueAt < now).length;
    const dueToday = followUps.filter(
      (item) => item.dueAt >= startToday && item.dueAt <= endToday,
    ).length;
    const visitsToday = followUps.filter(
      (item) =>
        item.type === "VISIT" &&
        item.dueAt >= startToday &&
        item.dueAt <= endToday,
    ).length;
    return {
      scope: access.canViewAll ? "team" : "mine",
      kpis: {
        activeClients: clients.length,
        hotLeads,
        overdue,
        dueToday,
        visitsToday,
        moderationPending: moderation.length,
        publishedProperties,
        notesToday: todayNotes.length,
      },
      pipeline: [...stages.entries()]
        .map(([stage, count]) => ({ stage, count }))
        .sort((a, b) => b.count - a.count),
      actions: actions.slice(0, 100),
      recentActivity: todayNotes,
      alerts: {
        clientsWithoutFollowUp: clients.filter(
          (client) =>
            !followUps.some((followUp) => followUp.clientId === client.id),
        ).length,
        unassignedModeration: moderation.filter(
          (property) => !property.moderationAssigneeId,
        ).length,
      },
    };
  }

  async listModerationProperties(
    access: InternalCrmAccess,
    status: PropertyStatus = PropertyStatus.PENDING_VERIFICATION,
  ) {
    const where: Prisma.PropertyWhereInput = {
      status,
      ...(!access.canViewAll ? { moderationAssigneeId: access.userId } : {}),
    };
    const items = await this.prisma.property.findMany({
      where,
      orderBy: { createdAt: "asc" },
      include: {
        media: { orderBy: { order: "asc" } },
        documents: { orderBy: { uploadedAt: "asc" } },
        owner: {
          include: {
            user: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
                phone: true,
              },
            },
          },
        },
        agency: {
          select: {
            id: true,
            name: true,
            partnershipStatus: true,
            verificationStatus: true,
          },
        },
        agent: {
          include: {
            user: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
              },
            },
          },
        },
        moderationAssignee: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            internalRole: true,
          },
        },
        statusHistory: { orderBy: { changedAt: "desc" }, take: 10 },
      },
    });
    return { items, total: items.length };
  }

  async moderateAssignedProperty(
    access: InternalCrmAccess,
    id: string,
    dto: CrmModeratePropertyDto,
  ) {
    const property = await this.prisma.property.findFirst({
      where: {
        id,
        status: PropertyStatus.PENDING_VERIFICATION,
        ...(!access.canViewAll ? { moderationAssigneeId: access.userId } : {}),
      },
      include: {
        owner: { select: { userId: true } },
        agent: { select: { userId: true } },
      },
    });
    if (!property) throw new NotFoundException("Assigned property not found");
    if (dto.status !== PropertyStatus.PUBLISHED && !dto.reason?.trim())
      throw new BadRequestException("A reason is required for this decision");

    if (dto.status === PropertyStatus.PUBLISHED) {
      await this.propertiesService.changeStatus(id, access.userId, {
        status: PropertyStatus.UNDER_REVIEW,
        reason: "Prise en charge par la validation CRM",
      });
      await this.propertiesService.changeStatus(id, access.userId, {
        status: PropertyStatus.APPROVED,
        reason: dto.reason ?? "Annonce approuvée par la validation CRM",
      });
      await this.propertiesService.changeStatus(id, access.userId, {
        status: PropertyStatus.PUBLISHED,
        reason: dto.reason ?? "Annonce publiée après validation CRM",
      });
    } else {
      await this.propertiesService.changeStatus(id, access.userId, dto);
    }
    await this.prisma.property.update({
      where: { id },
      data: { moderationAssigneeId: null },
    });
    const recipientIds = [
      property.owner?.userId,
      property.agent?.userId,
    ].filter(
      (value, index, values): value is string =>
        Boolean(value) && values.indexOf(value) === index,
    );
    if (recipientIds.length) {
      await this.prisma.notification.createMany({
        data: recipientIds.map((userId) => ({
          userId,
          event: "PROPERTY_STATUS_CHANGED",
          channel: "INTERNAL" as const,
          payload: {
            propertyId: id,
            reference: property.reference,
            status: dto.status,
            reason: dto.reason ?? null,
          },
        })),
      });
    }
    return this.prisma.property.findUnique({
      where: { id },
      include: { media: true, documents: true },
    });
  }

  async listInternalOwners() {
    const items = await this.prisma.ownerProfile.findMany({
      orderBy: [{ user: { firstName: "asc" } }, { user: { lastName: "asc" } }],
      include: {
        user: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            phone: true,
            status: true,
            createdAt: true,
          },
        },
        properties: {
          orderBy: { updatedAt: "desc" },
          select: {
            id: true,
            reference: true,
            title: true,
            type: true,
            transactionType: true,
            status: true,
            price: true,
            currency: true,
            city: true,
            commune: true,
            province: true,
            media: {
              orderBy: { order: "asc" },
              take: 1,
              select: { id: true, url: true },
            },
          },
        },
      },
    });
    return { items, total: items.length };
  }

  async listAvailableOwnerProperties() {
    const items = await this.prisma.property.findMany({
      where: { ownerId: null, ownerContactId: null },
      orderBy: { updatedAt: "desc" },
      select: {
        id: true,
        reference: true,
        title: true,
        type: true,
        transactionType: true,
        status: true,
        price: true,
        currency: true,
        city: true,
        commune: true,
        province: true,
        media: {
          orderBy: { order: "asc" },
          take: 1,
          select: { id: true, url: true },
        },
      },
    });
    return { items, total: items.length };
  }

  async createInternalOwner(
    access: InternalCrmAccess,
    dto: CreateInternalCrmOwnerDto,
  ) {
    const email = this.optionalText(dto.email)?.toLowerCase();
    const phone = this.optionalText(dto.phone);
    if (!email && !phone)
      throw new BadRequestException("An email or phone number is required");
    const propertyIds = [...new Set(dto.propertyIds)];
    const availableCount = await this.prisma.property.count({
      where: { id: { in: propertyIds }, ownerId: null, ownerContactId: null },
    });
    if (availableCount !== propertyIds.length)
      throw new BadRequestException(
        "One or more selected properties are already assigned to an owner",
      );

    const existing = await this.prisma.user.findFirst({
      where: {
        OR: [...(email ? [{ email }] : []), ...(phone ? [{ phone }] : [])],
      },
      select: { id: true },
    });
    if (existing)
      throw new ConflictException(
        "A user already uses this email or phone number",
      );

    const passwordHash = await argon2.hash(dto.password);
    const owner = await this.prisma.$transaction(async (tx) => {
      const created = await tx.ownerProfile.create({
        data: {
          user: {
            create: {
              firstName: dto.firstName.trim(),
              lastName: dto.lastName.trim(),
              email: email ?? null,
              phone: phone ?? null,
              passwordHash,
              roles: { create: { role: ExternalRole.OWNER } },
            },
          },
        },
        include: {
          user: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
              phone: true,
              status: true,
              createdAt: true,
            },
          },
        },
      });
      await tx.property.updateMany({
        where: { id: { in: propertyIds }, ownerId: null, ownerContactId: null },
        data: { ownerId: created.id },
      });
      return created;
    });
    return this.prisma.ownerProfile.findUnique({
      where: { id: owner.id },
      include: {
        user: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            phone: true,
            status: true,
            createdAt: true,
          },
        },
        properties: {
          select: {
            id: true,
            reference: true,
            title: true,
            type: true,
            transactionType: true,
            status: true,
            price: true,
            currency: true,
            city: true,
            commune: true,
            province: true,
            media: {
              orderBy: { order: "asc" },
              take: 1,
              select: { id: true, url: true },
            },
          },
        },
      },
    });
  }

  async listInternalClients(
    access: InternalCrmAccess,
    dto: ListInternalCrmClientsDto,
  ) {
    const query = dto.query?.trim();
    const where: Prisma.InternalCrmClientWhereInput = {
      archivedAt: null,
      ...(!access.canViewAll ? { createdById: access.userId } : {}),
      ...(query
        ? {
            OR: [
              { fullName: { contains: query, mode: "insensitive" } },
              { email: { contains: query, mode: "insensitive" } },
              { phone: { contains: query } },
              { company: { contains: query, mode: "insensitive" } },
            ],
          }
        : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.internalCrmClient.findMany({
        where,
        orderBy: { updatedAt: "desc" },
        skip: (dto.page - 1) * dto.limit,
        take: dto.limit,
      }),
      this.prisma.internalCrmClient.count({ where }),
    ]);
    return { items, total, page: dto.page, limit: dto.limit };
  }

  async listArchivedInternalClients(access: InternalCrmAccess, query?: string) {
    const term = query?.trim();
    const where: Prisma.InternalCrmClientWhereInput = {
      archivedAt: { not: null },
      ...(!access.canViewAll ? { createdById: access.userId } : {}),
      ...(term
        ? {
            OR: [
              { fullName: { contains: term, mode: "insensitive" } },
              { email: { contains: term, mode: "insensitive" } },
              { phone: { contains: term } },
              { company: { contains: term, mode: "insensitive" } },
            ],
          }
        : {}),
    };
    const items = await this.prisma.internalCrmClient.findMany({
      where,
      orderBy: { archivedAt: "desc" },
    });
    return { items, total: items.length };
  }

  async restoreInternalClient(access: InternalCrmAccess, id: string) {
    const result = await this.prisma.internalCrmClient.updateMany({
      where: {
        id,
        archivedAt: { not: null },
        ...(!access.canViewAll ? { createdById: access.userId } : {}),
      },
      data: { archivedAt: null },
    });
    if (!result.count) throw new NotFoundException("Archived client not found");
    return this.prisma.internalCrmClient.findUnique({ where: { id } });
  }

  async listArchivedProperties() {
    const items = await this.prisma.property.findMany({
      where: { status: PropertyStatus.ARCHIVED },
      orderBy: { updatedAt: "desc" },
      include: {
        media: { orderBy: { order: "asc" }, take: 1 },
        owner: {
          include: {
            user: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
                phone: true,
              },
            },
          },
        },
        agency: { select: { id: true, name: true } },
        agent: {
          include: {
            user: { select: { id: true, firstName: true, lastName: true } },
          },
        },
        statusHistory: {
          where: { toStatus: PropertyStatus.ARCHIVED },
          orderBy: { changedAt: "desc" },
          take: 1,
        },
      },
    });
    return { items, total: items.length };
  }

  async restoreArchivedProperty(access: InternalCrmAccess, id: string) {
    const property = await this.prisma.property.findFirst({
      where: { id, status: PropertyStatus.ARCHIVED },
      include: {
        statusHistory: {
          where: { toStatus: PropertyStatus.ARCHIVED },
          orderBy: { changedAt: "desc" },
          take: 1,
        },
      },
    });
    if (!property) throw new NotFoundException("Archived property not found");
    let target = property.statusHistory[0]?.fromStatus ?? PropertyStatus.DRAFT;
    if (target === PropertyStatus.ARCHIVED) target = PropertyStatus.DRAFT;
    if (
      target === PropertyStatus.PUBLISHED &&
      !property.ownerId &&
      !property.ownerContactId
    )
      target = PropertyStatus.DRAFT;
    return this.prisma.$transaction(async (tx) => {
      const restored = await tx.property.update({
        where: { id },
        data: {
          status: target,
          withdrawnAt: null,
          withdrawalReason: null,
          ...(target === PropertyStatus.PUBLISHED
            ? { publishedAt: property.publishedAt ?? new Date() }
            : {}),
        },
      });
      await tx.propertyStatusHistory.create({
        data: {
          propertyId: id,
          fromStatus: PropertyStatus.ARCHIVED,
          toStatus: target,
          reason: "Restored from CRM archive",
          changedById: access.userId,
        },
      });
      return restored;
    });
  }

  async createInternalClient(
    access: InternalCrmAccess,
    dto: CreateInternalCrmClientDto,
  ) {
    const email = this.optionalText(dto.email)?.toLowerCase();
    const phone = this.optionalText(dto.phone);
    if (email || phone) {
      const duplicate = await this.prisma.internalCrmClient.findFirst({
        where: {
          createdById: access.userId,
          OR: [...(email ? [{ email }] : []), ...(phone ? [{ phone }] : [])],
        },
        select: { id: true },
      });
      if (duplicate)
        throw new ConflictException(
          "A client with this email or phone already exists",
        );
    }
    if (
      dto.budgetMin !== undefined &&
      dto.budgetMax !== undefined &&
      dto.budgetMin > dto.budgetMax
    ) {
      throw new BadRequestException(
        "Minimum budget cannot exceed maximum budget",
      );
    }
    const created = await this.prisma.internalCrmClient.create({
      data: {
        fullName: dto.fullName.trim(),
        email,
        phone,
        whatsapp: this.optionalText(dto.whatsapp),
        birthday: dto.birthday ? new Date(dto.birthday) : undefined,
        nationality: this.optionalText(dto.nationality),
        company: this.optionalText(dto.company),
        role: this.optionalText(dto.role),
        clientType: this.optionalText(dto.clientType),
        familySize: dto.familySize,
        importantThings: this.optionalText(dto.importantThings),
        requirementTransactionType: this.optionalText(
          dto.requirementTransactionType,
        ),
        propertyTypeNeeded: this.optionalText(dto.propertyTypeNeeded),
        urgency: this.optionalText(dto.urgency),
        preferredLocation: this.optionalText(dto.preferredLocation),
        preferredLatitude: dto.preferredLatitude,
        preferredLongitude: dto.preferredLongitude,
        preferredRadiusKm: dto.preferredRadiusKm,
        budgetMin: dto.budgetMin,
        budgetMax: dto.budgetMax,
        currency: dto.currency,
        bedroomsNeeded: dto.bedroomsNeeded,
        bathroomsNeeded: dto.bathroomsNeeded,
        furnishedPreference: this.optionalText(dto.furnishedPreference),
        generatorPreference: this.optionalText(dto.generatorPreference),
        parkingPreference: this.optionalText(dto.parkingPreference),
        leadSource: this.optionalText(dto.leadSource),
        priority: this.optionalText(dto.priority),
        salesStage: this.optionalText(dto.salesStage),
        decisionMaker: dto.decisionMaker,
        nextFollowUpAt: dto.nextFollowUpAt
          ? new Date(dto.nextFollowUpAt)
          : undefined,
        preferredContact: this.optionalText(dto.preferredContact),
        notes: this.optionalText(dto.notes),
        createdById: access.userId,
      },
    });
    await this.automateClientStage(created);
    return created;
  }

  private internalClientData(
    dto: UpdateInternalCrmClientDto,
  ): Prisma.InternalCrmClientUpdateInput {
    return {
      ...(dto.fullName !== undefined ? { fullName: dto.fullName.trim() } : {}),
      ...(dto.email !== undefined
        ? { email: this.optionalText(dto.email)?.toLowerCase() }
        : {}),
      ...(dto.phone !== undefined
        ? { phone: this.optionalText(dto.phone) }
        : {}),
      ...(dto.whatsapp !== undefined
        ? { whatsapp: this.optionalText(dto.whatsapp) }
        : {}),
      ...(dto.birthday !== undefined
        ? { birthday: dto.birthday ? new Date(dto.birthday) : null }
        : {}),
      ...(dto.nationality !== undefined
        ? { nationality: this.optionalText(dto.nationality) }
        : {}),
      ...(dto.company !== undefined
        ? { company: this.optionalText(dto.company) }
        : {}),
      ...(dto.role !== undefined ? { role: this.optionalText(dto.role) } : {}),
      ...(dto.clientType !== undefined
        ? { clientType: this.optionalText(dto.clientType) }
        : {}),
      ...(dto.familySize !== undefined ? { familySize: dto.familySize } : {}),
      ...(dto.importantThings !== undefined
        ? { importantThings: this.optionalText(dto.importantThings) }
        : {}),
      ...(dto.requirementTransactionType !== undefined
        ? {
            requirementTransactionType: this.optionalText(
              dto.requirementTransactionType,
            ),
          }
        : {}),
      ...(dto.propertyTypeNeeded !== undefined
        ? { propertyTypeNeeded: this.optionalText(dto.propertyTypeNeeded) }
        : {}),
      ...(dto.urgency !== undefined
        ? { urgency: this.optionalText(dto.urgency) }
        : {}),
      ...(dto.preferredLocation !== undefined
        ? { preferredLocation: this.optionalText(dto.preferredLocation) }
        : {}),
      ...(dto.preferredLatitude !== undefined
        ? { preferredLatitude: dto.preferredLatitude }
        : {}),
      ...(dto.preferredLongitude !== undefined
        ? { preferredLongitude: dto.preferredLongitude }
        : {}),
      ...(dto.preferredRadiusKm !== undefined
        ? { preferredRadiusKm: dto.preferredRadiusKm }
        : {}),
      ...(dto.budgetMin !== undefined ? { budgetMin: dto.budgetMin } : {}),
      ...(dto.budgetMax !== undefined ? { budgetMax: dto.budgetMax } : {}),
      ...(dto.currency !== undefined ? { currency: dto.currency } : {}),
      ...(dto.bedroomsNeeded !== undefined
        ? { bedroomsNeeded: dto.bedroomsNeeded }
        : {}),
      ...(dto.bathroomsNeeded !== undefined
        ? { bathroomsNeeded: dto.bathroomsNeeded }
        : {}),
      ...(dto.furnishedPreference !== undefined
        ? { furnishedPreference: this.optionalText(dto.furnishedPreference) }
        : {}),
      ...(dto.generatorPreference !== undefined
        ? { generatorPreference: this.optionalText(dto.generatorPreference) }
        : {}),
      ...(dto.parkingPreference !== undefined
        ? { parkingPreference: this.optionalText(dto.parkingPreference) }
        : {}),
      ...(dto.leadSource !== undefined
        ? { leadSource: this.optionalText(dto.leadSource) }
        : {}),
      ...(dto.priority !== undefined
        ? { priority: this.optionalText(dto.priority) }
        : {}),
      ...(dto.salesStage !== undefined
        ? { salesStage: this.optionalText(dto.salesStage) }
        : {}),
      ...(dto.decisionMaker !== undefined
        ? { decisionMaker: dto.decisionMaker }
        : {}),
      ...(dto.nextFollowUpAt !== undefined
        ? {
            nextFollowUpAt: dto.nextFollowUpAt
              ? new Date(dto.nextFollowUpAt)
              : null,
          }
        : {}),
      ...(dto.preferredContact !== undefined
        ? { preferredContact: this.optionalText(dto.preferredContact) }
        : {}),
      ...(dto.notes !== undefined
        ? { notes: this.optionalText(dto.notes) }
        : {}),
    };
  }

  async updateInternalClient(
    access: InternalCrmAccess,
    id: string,
    dto: UpdateInternalCrmClientDto,
  ) {
    const current = await this.prisma.internalCrmClient.findFirst({
      where: {
        id,
        archivedAt: null,
        ...(!access.canViewAll ? { createdById: access.userId } : {}),
      },
    });
    if (!current) throw new NotFoundException("Client not found");
    const budgetMin = dto.budgetMin ?? Number(current.budgetMin ?? 0);
    const budgetMax = dto.budgetMax ?? Number(current.budgetMax ?? 0);
    if (budgetMin && budgetMax && budgetMin > budgetMax)
      throw new BadRequestException(
        "Minimum budget cannot exceed maximum budget",
      );
    const email = dto.email?.trim().toLowerCase();
    const phone = dto.phone?.trim();
    if (email || phone) {
      const duplicate = await this.prisma.internalCrmClient.findFirst({
        where: {
          id: { not: id },
          createdById: current.createdById,
          archivedAt: null,
          OR: [...(email ? [{ email }] : []), ...(phone ? [{ phone }] : [])],
        },
        select: { id: true },
      });
      if (duplicate)
        throw new ConflictException(
          "A client with this email or phone already exists",
        );
    }
    const updated = await this.prisma.internalCrmClient.update({
      where: { id },
      data: this.internalClientData(dto),
    });
    if (
      dto.salesStage !== undefined ||
      dto.nextFollowUpAt !== undefined ||
      dto.urgency !== undefined ||
      dto.priority !== undefined
    )
      await this.automateClientStage(updated);
    return updated;
  }

  async archiveInternalClient(access: InternalCrmAccess, id: string) {
    const result = await this.prisma.internalCrmClient.updateMany({
      where: {
        id,
        archivedAt: null,
        ...(!access.canViewAll ? { createdById: access.userId } : {}),
      },
      data: { archivedAt: new Date() },
    });
    if (!result.count) throw new NotFoundException("Client not found");
    return { id, archived: true };
  }

  async deleteInternalClient(access: InternalCrmAccess, id: string) {
    const result = await this.prisma.internalCrmClient.deleteMany({
      where: {
        id,
        ...(!access.canViewAll ? { createdById: access.userId } : {}),
      },
    });
    if (!result.count) throw new NotFoundException("Client not found");
    return { id, deleted: true };
  }

  async listInternalNotes(
    access: InternalCrmAccess,
    dto: ListInternalCrmNotesDto,
  ) {
    const where: Prisma.InternalCrmNoteWhereInput = {
      client: {
        archivedAt: null,
        ...(!access.canViewAll ? { createdById: access.userId } : {}),
      },
      ...(dto.clientId ? { clientId: dto.clientId } : {}),
      ...(dto.propertyId ? { propertyId: dto.propertyId } : {}),
      ...(dto.type ? { type: dto.type } : {}),
      ...(dto.result ? { result: dto.result } : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.internalCrmNote.findMany({
        where,
        include: internalNoteInclude,
        orderBy: [{ occurredAt: "desc" }, { createdAt: "desc" }],
        skip: (dto.page - 1) * dto.limit,
        take: dto.limit,
      }),
      this.prisma.internalCrmNote.count({ where }),
    ]);
    return { items, total, page: dto.page, limit: dto.limit };
  }

  async createInternalNote(
    access: InternalCrmAccess,
    dto: CreateInternalCrmNoteDto,
  ) {
    await this.assertInternalClientProperty(
      access,
      dto.clientId,
      dto.propertyId,
    );
    const note = await this.prisma.internalCrmNote.create({
      data: {
        clientId: dto.clientId,
        propertyId: dto.propertyId || null,
        createdById: access.userId,
        type: dto.type,
        result: dto.result || null,
        summary: dto.summary.trim(),
        nextAction: this.nullableText(dto.nextAction),
        importantReminder: this.nullableText(dto.importantReminder),
        followUpAt: dto.followUpAt ? new Date(dto.followUpAt) : null,
        updatedStatus: this.nullableText(dto.updatedStatus),
        occurredAt: dto.occurredAt ? new Date(dto.occurredAt) : new Date(),
      },
      include: internalNoteInclude,
    });
    if (dto.updatedStatus?.trim()) {
      const client = await this.prisma.internalCrmClient.update({
        where: { id: dto.clientId },
        data: { salesStage: dto.updatedStatus.trim() },
      });
      await this.automateClientStage(client);
    }
    if (dto.followUpAt) {
      await this.createAutomatedFollowUp(dto.clientId, access.userId, {
        type:
          dto.type === "VISIT"
            ? "VISIT"
            : dto.type === "WHATSAPP"
              ? "WHATSAPP"
              : "CALL",
        reason: dto.nextAction?.trim() || "Relance apres interaction CRM",
        dueAt: new Date(dto.followUpAt),
        propertyId: dto.propertyId,
      });
    }
    return note;
  }

  async updateInternalNote(
    access: InternalCrmAccess,
    id: string,
    dto: UpdateInternalCrmNoteDto,
  ) {
    const note = await this.prisma.internalCrmNote.findFirst({
      where: {
        id,
        client: {
          ...(!access.canViewAll ? { createdById: access.userId } : {}),
        },
      },
    });
    if (!note) throw new NotFoundException("Note not found");
    await this.assertInternalClientProperty(
      access,
      dto.clientId ?? note.clientId,
      dto.propertyId === undefined ? note.propertyId : dto.propertyId,
    );
    return this.prisma.internalCrmNote.update({
      where: { id },
      data: {
        ...(dto.clientId !== undefined ? { clientId: dto.clientId } : {}),
        ...(dto.propertyId !== undefined
          ? { propertyId: dto.propertyId || null }
          : {}),
        ...(dto.type !== undefined ? { type: dto.type } : {}),
        ...(dto.result !== undefined ? { result: dto.result || null } : {}),
        ...(dto.summary !== undefined ? { summary: dto.summary.trim() } : {}),
        ...(dto.nextAction !== undefined
          ? { nextAction: this.nullableText(dto.nextAction) }
          : {}),
        ...(dto.importantReminder !== undefined
          ? { importantReminder: this.nullableText(dto.importantReminder) }
          : {}),
        ...(dto.followUpAt !== undefined
          ? { followUpAt: dto.followUpAt ? new Date(dto.followUpAt) : null }
          : {}),
        ...(dto.updatedStatus !== undefined
          ? { updatedStatus: this.nullableText(dto.updatedStatus) }
          : {}),
        ...(dto.occurredAt !== undefined
          ? { occurredAt: new Date(dto.occurredAt) }
          : {}),
      },
      include: internalNoteInclude,
    });
  }

  async deleteInternalNote(access: InternalCrmAccess, id: string) {
    const result = await this.prisma.internalCrmNote.deleteMany({
      where: {
        id,
        client: {
          ...(!access.canViewAll ? { createdById: access.userId } : {}),
        },
      },
    });
    if (!result.count) throw new NotFoundException("Note not found");
    return { id, deleted: true };
  }

  private nullableText(value?: string | null) {
    return value?.trim() || null;
  }

  private async assertInternalClientProperty(
    access: InternalCrmAccess,
    clientId: string,
    propertyId?: string | null,
  ) {
    const [client, property] = await Promise.all([
      this.prisma.internalCrmClient.findFirst({
        where: {
          id: clientId,
          archivedAt: null,
          ...(!access.canViewAll ? { createdById: access.userId } : {}),
        },
        select: { id: true },
      }),
      propertyId
        ? this.prisma.property.findUnique({
            where: { id: propertyId },
            select: { id: true },
          })
        : Promise.resolve(null),
    ]);
    if (!client) throw new NotFoundException("Client not found");
    if (propertyId && !property)
      throw new NotFoundException("Property not found");
  }

  async listInternalFollowUps(
    access: InternalCrmAccess,
    dto: ListInternalCrmFollowUpsDto,
  ) {
    const where: Prisma.InternalCrmFollowUpWhereInput = {
      client: {
        archivedAt: null,
        ...(!access.canViewAll ? { createdById: access.userId } : {}),
      },
      ...(dto.clientId ? { clientId: dto.clientId } : {}),
      ...(dto.type ? { type: dto.type } : {}),
      ...(dto.status ? { status: dto.status } : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.internalCrmFollowUp.findMany({
        where,
        include: internalFollowUpInclude,
        orderBy: [{ status: "asc" }, { dueAt: "asc" }],
        skip: (dto.page - 1) * dto.limit,
        take: dto.limit,
      }),
      this.prisma.internalCrmFollowUp.count({ where }),
    ]);
    return { items, total, page: dto.page, limit: dto.limit };
  }

  async createInternalFollowUp(
    access: InternalCrmAccess,
    dto: CreateInternalCrmFollowUpDto,
  ) {
    await this.assertInternalClientProperty(
      access,
      dto.clientId,
      dto.propertyId,
    );
    const status = dto.status ?? "PENDING";
    return this.prisma.internalCrmFollowUp.create({
      data: {
        clientId: dto.clientId,
        propertyId: dto.propertyId || null,
        createdById: access.userId,
        type: dto.type,
        status,
        reason: dto.reason.trim(),
        result: this.nullableText(dto.result),
        dueAt: new Date(dto.dueAt),
        completedAt: status === "COMPLETED" ? new Date() : null,
      },
      include: internalFollowUpInclude,
    });
  }

  async updateInternalFollowUp(
    access: InternalCrmAccess,
    id: string,
    dto: UpdateInternalCrmFollowUpDto,
  ) {
    const followUp = await this.prisma.internalCrmFollowUp.findFirst({
      where: {
        id,
        client: {
          archivedAt: null,
          ...(!access.canViewAll ? { createdById: access.userId } : {}),
        },
      },
    });
    if (!followUp) throw new NotFoundException("Follow-up not found");
    if (dto.clientId !== undefined || dto.propertyId !== undefined) {
      await this.assertInternalClientProperty(
        access,
        dto.clientId ?? followUp.clientId,
        dto.propertyId === undefined ? followUp.propertyId : dto.propertyId,
      );
    }
    const completedAt =
      dto.status === "COMPLETED"
        ? (followUp.completedAt ?? new Date())
        : dto.status !== undefined
          ? null
          : undefined;
    return this.prisma.internalCrmFollowUp.update({
      where: { id },
      data: {
        ...(dto.clientId !== undefined ? { clientId: dto.clientId } : {}),
        ...(dto.propertyId !== undefined
          ? { propertyId: dto.propertyId || null }
          : {}),
        ...(dto.type !== undefined ? { type: dto.type } : {}),
        ...(dto.status !== undefined
          ? { status: dto.status, completedAt }
          : {}),
        ...(dto.reason !== undefined ? { reason: dto.reason.trim() } : {}),
        ...(dto.result !== undefined
          ? { result: this.nullableText(dto.result) }
          : {}),
        ...(dto.dueAt !== undefined ? { dueAt: new Date(dto.dueAt) } : {}),
      },
      include: internalFollowUpInclude,
    });
  }

  async deleteInternalFollowUp(access: InternalCrmAccess, id: string) {
    const result = await this.prisma.internalCrmFollowUp.deleteMany({
      where: {
        id,
        client: {
          archivedAt: null,
          ...(!access.canViewAll ? { createdById: access.userId } : {}),
        },
      },
    });
    if (!result.count) throw new NotFoundException("Follow-up not found");
    return { id, deleted: true };
  }

  private async membership(userId: string) {
    const member = await this.prisma.agencyMember.findFirst({
      where: { userId, status: AgencyMemberStatus.ACTIVE },
      include: { agency: true },
    });
    const profile = await this.prisma.agentProfile.findUnique({
      where: { userId },
      include: { agency: true },
    });
    const agency = member?.agency ?? profile?.agency;
    if (!agency) throw new ForbiddenException("You do not belong to an agency");
    return { agency, member, profile };
  }

  async createPublishedProperty(
    access: InternalCrmAccess,
    dto: CreatePropertyDto,
  ) {
    const agent = await this.prisma.agentProfile.upsert({
      where: { userId: access.userId },
      update: { isInternal: true },
      create: {
        userId: access.userId,
        isInternal: true,
        specialties: [],
        languages: [],
      },
    });

    return this.propertiesService.createPublishedForCrm(
      null,
      agent.id,
      access.userId,
      dto,
    );
  }

  async listInternalProperties(query: CrmPropertiesQueryDto) {
    const { page = 1, limit = 100 } = query;
    const where = { status: PropertyStatus.PUBLISHED };
    const [items, total] = await Promise.all([
      this.prisma.property.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        skip: (page - 1) * limit,
        take: limit,
        include: propertyPublicInclude,
      }),
      this.prisma.property.count({ where }),
    ]);
    // Authorized CRM editors need the stored amounts, including hidden prices.
    return { items, total, page, limit };
  }

  private async findInternalProperty(id: string) {
    const property = await this.prisma.property.findUnique({
      where: { id },
      select: {
        id: true,
        status: true,
      },
    });
    if (!property) throw new NotFoundException("Property not found");
    return property;
  }

  async updateInternalProperty(
    access: InternalCrmAccess,
    id: string,
    dto: UpdatePropertyDto,
  ) {
    await this.findInternalProperty(id);
    return this.propertiesService.updateForCrm(id, access.userId, dto);
  }

  async archiveInternalProperty(
    access: InternalCrmAccess,
    id: string,
    reason?: string,
  ) {
    const property = await this.findInternalProperty(id);
    if (property.status === PropertyStatus.ARCHIVED) return property;
    const normalizedReason = reason?.trim() || "Archivée depuis le CRM";
    const archived = await this.prisma.property.update({
      where: { id },
      data: {
        status: PropertyStatus.ARCHIVED,
        withdrawnAt: new Date(),
        withdrawalReason: normalizedReason,
      },
    });
    await this.prisma.propertyStatusHistory.create({
      data: {
        propertyId: id,
        fromStatus: property.status,
        toStatus: PropertyStatus.ARCHIVED,
        reason: normalizedReason,
        changedById: access.userId,
      },
    });
    return archived;
  }

  async deleteInternalProperty(access: InternalCrmAccess, id: string) {
    const property = await this.findInternalProperty(id);
    const reason = "Supprimée depuis le CRM";
    await this.prisma.property.update({
      where: { id },
      data: {
        status: PropertyStatus.ARCHIVED,
        withdrawnAt: new Date(),
        withdrawalReason: reason,
      },
    });
    await this.prisma.propertyStatusHistory.create({
      data: {
        propertyId: id,
        fromStatus: property.status,
        toStatus: PropertyStatus.ARCHIVED,
        reason,
        changedById: access.userId,
      },
    });
    return { deleted: true, id };
  }

  private async resolveAgent(
    agencyId: string,
    agentId?: string,
    propertyId?: string,
  ) {
    if (agentId) {
      const agent = await this.prisma.agentProfile.findFirst({
        where: { id: agentId, agencyId },
      });
      if (!agent) throw new NotFoundException("Agent not found in your agency");
      return agent.id;
    }
    if (propertyId) {
      const property = await this.prisma.property.findFirst({
        where: { id: propertyId, agencyId },
        select: { agentId: true },
      });
      if (!property)
        throw new NotFoundException("Property not found in your agency");
      if (property.agentId) return property.agentId;
    }
    const fallback = await this.prisma.agentProfile.findFirst({
      where: { agencyId, verificationStatus: "VERIFIED" },
      orderBy: { createdAt: "asc" },
    });
    return fallback?.id ?? null;
  }

  private normalizeContactData(
    dto: CreateAgencyContactDto | UpdateAgencyContactDto,
  ) {
    return {
      ...(dto.type ? { type: dto.type } : {}),
      ...(dto.fullName !== undefined ? { fullName: dto.fullName.trim() } : {}),
      ...(dto.email !== undefined
        ? { email: dto.email.trim().toLowerCase() || null }
        : {}),
      ...(dto.phone !== undefined ? { phone: dto.phone.trim() || null } : {}),
      ...(dto.notes !== undefined ? { notes: dto.notes.trim() || null } : {}),
      ...(dto.company !== undefined
        ? { company: dto.company.trim() || null }
        : {}),
      ...(dto.role !== undefined ? { role: dto.role.trim() || null } : {}),
      ...(dto.nationality !== undefined
        ? { nationality: dto.nationality.trim() || null }
        : {}),
      ...(dto.language !== undefined
        ? { language: dto.language.trim() || null }
        : {}),
      ...(dto.budgetMin !== undefined ? { budgetMin: dto.budgetMin } : {}),
      ...(dto.budgetMax !== undefined ? { budgetMax: dto.budgetMax } : {}),
      ...(dto.currency !== undefined ? { currency: dto.currency } : {}),
      ...(dto.interest !== undefined
        ? { interest: dto.interest.trim() || null }
        : {}),
      ...(dto.preferredCommunes !== undefined
        ? { preferredCommunes: dto.preferredCommunes }
        : {}),
      ...(dto.relationshipStrength !== undefined
        ? { relationshipStrength: dto.relationshipStrength.trim() || null }
        : {}),
      ...(dto.privateNotes !== undefined
        ? { privateNotes: dto.privateNotes.trim() || null }
        : {}),
      ...(dto.externalId !== undefined
        ? { externalId: dto.externalId.trim() || null }
        : {}),
      ...(dto.birthday !== undefined
        ? { birthday: dto.birthday ? new Date(dto.birthday) : null }
        : {}),
      ...(dto.whatsapp !== undefined
        ? { whatsapp: dto.whatsapp.trim() || null }
        : {}),
      ...(dto.clientType !== undefined
        ? { clientType: dto.clientType.trim() || null }
        : {}),
      ...(dto.familySize !== undefined ? { familySize: dto.familySize } : {}),
      ...(dto.importantThings !== undefined
        ? { importantThings: dto.importantThings.trim() || null }
        : {}),
      ...(dto.requirementTransactionType !== undefined
        ? {
            requirementTransactionType:
              dto.requirementTransactionType.trim() || null,
          }
        : {}),
      ...(dto.propertyTypeNeeded !== undefined
        ? { propertyTypeNeeded: dto.propertyTypeNeeded.trim() || null }
        : {}),
      ...(dto.urgency !== undefined
        ? { urgency: dto.urgency.trim() || null }
        : {}),
      ...(dto.preferredLocation !== undefined
        ? { preferredLocation: dto.preferredLocation.trim() || null }
        : {}),
      ...(dto.bedroomsNeeded !== undefined
        ? { bedroomsNeeded: dto.bedroomsNeeded.trim() || null }
        : {}),
      ...(dto.bathroomsNeeded !== undefined
        ? { bathroomsNeeded: dto.bathroomsNeeded.trim() || null }
        : {}),
      ...(dto.furnishedPreference !== undefined
        ? { furnishedPreference: dto.furnishedPreference.trim() || null }
        : {}),
      ...(dto.generatorPreference !== undefined
        ? { generatorPreference: dto.generatorPreference.trim() || null }
        : {}),
      ...(dto.parkingPreference !== undefined
        ? { parkingPreference: dto.parkingPreference.trim() || null }
        : {}),
      ...(dto.otherRequirements !== undefined
        ? { otherRequirements: dto.otherRequirements.trim() || null }
        : {}),
      ...(dto.leadSource !== undefined
        ? { leadSource: dto.leadSource.trim() || null }
        : {}),
      ...(dto.priority !== undefined
        ? { priority: dto.priority.trim() || null }
        : {}),
      ...(dto.salesStage !== undefined
        ? { salesStage: dto.salesStage.trim() || null }
        : {}),
      ...(dto.decisionMaker !== undefined
        ? { decisionMaker: dto.decisionMaker }
        : {}),
      ...(dto.nextFollowUpAt !== undefined
        ? {
            nextFollowUpAt: dto.nextFollowUpAt
              ? new Date(dto.nextFollowUpAt)
              : null,
          }
        : {}),
      ...(dto.preferredContact !== undefined
        ? { preferredContact: dto.preferredContact.trim() || null }
        : {}),
    };
  }

  private async assertUniqueContact(
    agencyId: string,
    email?: string | null,
    phone?: string | null,
    excludeId?: string,
  ) {
    const identifiers = [
      ...(email ? [{ email }] : []),
      ...(phone ? [{ phone }] : []),
    ];
    if (!identifiers.length) return;
    const existing = await this.prisma.agencyContact.findFirst({
      where: {
        agencyId,
        ...(excludeId ? { id: { not: excludeId } } : {}),
        OR: identifiers,
      },
    });
    if (existing)
      throw new ConflictException(
        "A contact with this email or phone already exists",
      );
  }

  async createContact(userId: string, dto: CreateAgencyContactDto) {
    const { agency } = await this.membership(userId);
    const data = this.normalizeContactData(dto);
    await this.assertUniqueContact(agency.id, data.email, data.phone);
    return this.prisma.agencyContact.create({
      data: {
        agencyId: agency.id,
        ...data,
        type: dto.type,
        fullName: dto.fullName.trim(),
      },
    });
  }

  async listContacts(userId: string, dto: ListAgencyContactsDto) {
    const { agency } = await this.membership(userId);
    const query = dto.query?.trim();
    const where: Prisma.AgencyContactWhereInput = {
      agencyId: agency.id,
      ...(dto.type ? { type: dto.type } : {}),
      ...(query
        ? {
            OR: [
              { fullName: { contains: query, mode: "insensitive" } },
              { email: { contains: query, mode: "insensitive" } },
              { phone: { contains: query } },
            ],
          }
        : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.agencyContact.findMany({
        where,
        orderBy: { updatedAt: "desc" },
        skip: (dto.page - 1) * dto.limit,
        take: dto.limit,
      }),
      this.prisma.agencyContact.count({ where }),
    ]);
    return { items, total, page: dto.page, limit: dto.limit };
  }

  async updateContact(userId: string, id: string, dto: UpdateAgencyContactDto) {
    const { agency } = await this.membership(userId);
    const contact = await this.prisma.agencyContact.findFirst({
      where: { id, agencyId: agency.id },
    });
    if (!contact) throw new NotFoundException("Contact not found");
    const data = this.normalizeContactData(dto);
    await this.assertUniqueContact(
      agency.id,
      data.email ?? contact.email,
      data.phone ?? contact.phone,
      id,
    );
    return this.prisma.agencyContact.update({ where: { id }, data });
  }

  async deleteContact(userId: string, id: string) {
    const { agency } = await this.membership(userId);
    const result = await this.prisma.agencyContact.deleteMany({
      where: { id, agencyId: agency.id },
    });
    if (!result.count) throw new NotFoundException("Contact not found");
    return { deleted: true };
  }

  async create(userId: string, dto: CreateLeadDto, clientUserId?: string) {
    const { agency } = await this.membership(userId);
    if (!dto.fullName && !dto.email && !dto.phone && !clientUserId)
      throw new ConflictException("Lead contact is required");
    const agentId = await this.resolveAgent(
      agency.id,
      dto.agentId,
      dto.propertyId,
    );
    await this.assertContact(agency.id, dto.contactId);
    const existing = await this.prisma.lead.findFirst({
      where: {
        isArchived: false,
        agent: { agencyId: agency.id },
        ...(dto.propertyId ? { propertyId: dto.propertyId } : {}),
        OR: [
          ...(dto.email ? [{ email: dto.email.toLowerCase().trim() }] : []),
          ...(dto.phone ? [{ phone: dto.phone.trim() }] : []),
          ...(clientUserId ? [{ clientUserId }] : []),
        ],
      },
      include: leadInclude,
    });
    if (existing) return { ...existing, deduplicated: true };
    return this.prisma.lead.create({
      data: {
        fullName: dto.fullName?.trim(),
        email: dto.email?.toLowerCase().trim(),
        phone: dto.phone?.trim(),
        source: dto.source,
        propertyId: dto.propertyId,
        agentId,
        clientUserId,
        contactId: dto.contactId,
        score: dto.score ?? 0,
      },
      include: leadInclude,
    });
  }

  async createAutomatic(input: {
    agencyId?: string | null;
    clientUserId?: string;
    fullName?: string;
    email?: string;
    phone?: string;
    source: LeadSource;
    propertyId?: string;
    message?: string;
  }) {
    if (!input.fullName && !input.email && !input.phone && !input.clientUserId)
      throw new BadRequestException("Lead contact is required");
    let agencyId = input.agencyId ?? null;
    if (!agencyId && input.propertyId) {
      const property = await this.prisma.property.findUnique({
        where: { id: input.propertyId },
        select: { agencyId: true },
      });
      agencyId = property?.agencyId ?? null;
    }
    if (!agencyId) return null;
    const agentId = await this.resolveAgent(
      agencyId,
      undefined,
      input.propertyId,
    );
    const existing = await this.prisma.lead.findFirst({
      where: {
        isArchived: false,
        agent: { agencyId },
        ...(input.propertyId ? { propertyId: input.propertyId } : {}),
        OR: [
          ...(input.email ? [{ email: input.email.toLowerCase().trim() }] : []),
          ...(input.phone ? [{ phone: input.phone.trim() }] : []),
          ...(input.clientUserId ? [{ clientUserId: input.clientUserId }] : []),
        ],
      },
    });
    if (existing) return existing;
    const lead = await this.prisma.lead.create({
      data: {
        clientUserId: input.clientUserId,
        fullName: input.fullName,
        email: input.email?.toLowerCase().trim(),
        phone: input.phone?.trim(),
        source: input.source,
        propertyId: input.propertyId,
        agentId,
        score: 0,
      },
    });
    if (input.message)
      await this.prisma.leadNote.create({
        data: { leadId: lead.id, type: "NOTE", content: input.message },
      });
    return lead;
  }

  async list(userId: string, dto: ListLeadsDto) {
    const { agency } = await this.membership(userId);
    const where: Prisma.LeadWhereInput = {
      agent: { agencyId: agency.id },
      isArchived: false,
      ...(dto.source ? { source: dto.source } : {}),
      ...(dto.status ? { status: dto.status } : {}),
      ...(dto.agentId ? { agentId: dto.agentId } : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.lead.findMany({
        where,
        include: leadInclude,
        orderBy: { createdAt: "desc" },
        skip: (dto.page - 1) * dto.limit,
        take: dto.limit,
      }),
      this.prisma.lead.count({ where }),
    ]);
    return { items, total, page: dto.page, limit: dto.limit };
  }

  async update(userId: string, id: string, dto: UpdateLeadDto) {
    const { agency } = await this.membership(userId);
    const lead = await this.prisma.lead.findFirst({
      where: { id, agent: { agencyId: agency.id }, isArchived: false },
    });
    if (!lead) throw new NotFoundException("Lead not found");
    if (dto.agentId) await this.resolveAgent(agency.id, dto.agentId);
    await this.assertContact(agency.id, dto.contactId);
    return this.prisma.lead.update({
      where: { id },
      data: dto,
      include: leadInclude,
    });
  }

  private async assertContact(agencyId: string, id?: string) {
    if (!id) return;
    if (
      !(await this.prisma.agencyContact.findFirst({
        where: { id, agencyId },
        select: { id: true },
      }))
    ) {
      throw new NotFoundException("Contact not found in your agency");
    }
  }

  private async assertLead(agencyId: string, id?: string) {
    if (!id) return;
    if (
      !(await this.prisma.lead.findFirst({
        where: { id, agent: { agencyId } },
        select: { id: true },
      }))
    ) {
      throw new NotFoundException("Lead not found in your agency");
    }
  }

  private async assertDeal(agencyId: string, id?: string) {
    if (!id) return;
    if (
      !(await this.prisma.deal.findFirst({
        where: { id, property: { agencyId } },
        select: { id: true },
      }))
    ) {
      throw new NotFoundException("Deal not found in your agency");
    }
  }

  private async assertAppointment(agencyId: string, id?: string) {
    if (!id) return;
    if (
      !(await this.prisma.appointment.findFirst({
        where: { id, property: { agencyId } },
        select: { id: true },
      }))
    ) {
      throw new NotFoundException("Viewing not found in your agency");
    }
  }

  async listDeals(userId: string, dto: ListOperationsDto) {
    const { agency } = await this.membership(userId);
    const where: Prisma.DealWhereInput = { property: { agencyId: agency.id } };
    const [items, total] = await Promise.all([
      this.prisma.deal.findMany({
        where,
        include: {
          property: { select: { id: true, reference: true, title: true } },
          contact: true,
          lead: {
            select: { id: true, fullName: true, email: true, phone: true },
          },
          agent: {
            include: { user: { select: { firstName: true, lastName: true } } },
          },
          commission: {
            include: { payments: { orderBy: { createdAt: "desc" } } },
          },
        },
        orderBy: { createdAt: "desc" },
        skip: (dto.page - 1) * dto.limit,
        take: dto.limit,
      }),
      this.prisma.deal.count({ where }),
    ]);
    return { items, total, page: dto.page, limit: dto.limit };
  }

  async createDeal(userId: string, dto: CreateAgencyDealDto) {
    const { agency } = await this.membership(userId);
    const property = await this.prisma.property.findFirst({
      where: { id: dto.propertyId, agencyId: agency.id },
      select: { id: true },
    });
    if (!property)
      throw new NotFoundException("Property not found in your agency");
    await Promise.all([
      this.assertContact(agency.id, dto.contactId),
      this.assertLead(agency.id, dto.leadId),
    ]);
    const agentId = await this.resolveAgent(
      agency.id,
      dto.agentId,
      dto.propertyId,
    );
    return this.prisma.deal.create({
      data: {
        ...dto,
        agentId,
        amount: dto.amount,
        depositPaid: dto.depositPaid,
        balanceDue: dto.balanceDue,
        expectedCloseAt: dto.expectedCloseAt
          ? new Date(dto.expectedCloseAt)
          : undefined,
      },
    });
  }

  async updateDeal(userId: string, id: string, dto: UpdateAgencyDealDto) {
    const { agency } = await this.membership(userId);
    await this.assertDeal(agency.id, id);
    if (
      dto.propertyId &&
      !(await this.prisma.property.findFirst({
        where: { id: dto.propertyId, agencyId: agency.id },
      }))
    )
      throw new NotFoundException("Property not found in your agency");
    await Promise.all([
      this.assertContact(agency.id, dto.contactId),
      this.assertLead(agency.id, dto.leadId),
    ]);
    const agentId = dto.agentId
      ? await this.resolveAgent(agency.id, dto.agentId)
      : undefined;
    return this.prisma.deal.update({
      where: { id },
      data: {
        ...dto,
        agentId,
        expectedCloseAt: dto.expectedCloseAt
          ? new Date(dto.expectedCloseAt)
          : undefined,
        closedAt:
          dto.stage === "WON" || dto.stage === "LOST" ? new Date() : undefined,
      },
    });
  }

  async listViewings(userId: string, dto: ListOperationsDto) {
    const { agency } = await this.membership(userId);
    const where: Prisma.AppointmentWhereInput = {
      property: { agencyId: agency.id },
    };
    const [items, total] = await Promise.all([
      this.prisma.appointment.findMany({
        where,
        include: {
          property: { select: { id: true, reference: true, title: true } },
          clientContact: true,
          client: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
              phone: true,
            },
          },
          agent: {
            include: { user: { select: { firstName: true, lastName: true } } },
          },
        },
        orderBy: { requestedSlot: "desc" },
        skip: (dto.page - 1) * dto.limit,
        take: dto.limit,
      }),
      this.prisma.appointment.count({ where }),
    ]);
    return { items, total, page: dto.page, limit: dto.limit };
  }

  async createViewing(userId: string, dto: CreateAgencyViewingDto) {
    const { agency } = await this.membership(userId);
    const property = await this.prisma.property.findFirst({
      where: { id: dto.propertyId, agencyId: agency.id },
      select: { id: true },
    });
    if (!property)
      throw new NotFoundException("Property not found in your agency");
    await this.assertContact(agency.id, dto.contactId);
    const agentId = await this.resolveAgent(
      agency.id,
      dto.agentId,
      dto.propertyId,
    );
    return this.prisma.appointment.create({
      data: {
        propertyId: dto.propertyId,
        clientContactId: dto.contactId,
        requestedSlot: new Date(dto.requestedSlot),
        agentId,
        notes: dto.notes,
      },
    });
  }

  async updateViewing(userId: string, id: string, dto: UpdateAgencyViewingDto) {
    const { agency } = await this.membership(userId);
    await this.assertAppointment(agency.id, id);
    const agentId = dto.agentId
      ? await this.resolveAgent(agency.id, dto.agentId)
      : undefined;
    return this.prisma.appointment.update({
      where: { id },
      data: {
        ...dto,
        agentId,
        followUpAt: dto.followUpAt ? new Date(dto.followUpAt) : undefined,
      },
    });
  }

  async listTasks(userId: string, dto: ListOperationsDto) {
    const { agency } = await this.membership(userId);
    const where = { agencyId: agency.id };
    const [items, total] = await Promise.all([
      this.prisma.task.findMany({
        where,
        include: {
          contact: true,
          lead: { select: { id: true, fullName: true } },
          deal: { select: { id: true, title: true } },
          assignedAgent: {
            include: { user: { select: { firstName: true, lastName: true } } },
          },
        },
        orderBy: [{ status: "asc" }, { dueAt: "asc" }],
        skip: (dto.page - 1) * dto.limit,
        take: dto.limit,
      }),
      this.prisma.task.count({ where }),
    ]);
    return { items, total, page: dto.page, limit: dto.limit };
  }

  async createTask(userId: string, dto: CreateAgencyTaskDto) {
    const { agency } = await this.membership(userId);
    await Promise.all([
      this.assertContact(agency.id, dto.contactId),
      this.assertLead(agency.id, dto.leadId),
      this.assertDeal(agency.id, dto.dealId),
      this.assertAppointment(agency.id, dto.appointmentId),
    ]);
    const assignedAgentId = dto.assignedAgentId
      ? await this.resolveAgent(agency.id, dto.assignedAgentId)
      : undefined;
    return this.prisma.task.create({
      data: {
        ...dto,
        agencyId: agency.id,
        assignedAgentId,
        dueAt: dto.dueAt ? new Date(dto.dueAt) : undefined,
        completedAt:
          dto.status === TaskStatus.COMPLETED ? new Date() : undefined,
      },
    });
  }

  async updateTask(userId: string, id: string, dto: UpdateAgencyTaskDto) {
    const { agency } = await this.membership(userId);
    if (
      !(await this.prisma.task.findFirst({
        where: { id, agencyId: agency.id },
      }))
    )
      throw new NotFoundException("Task not found");
    await Promise.all([
      this.assertContact(agency.id, dto.contactId),
      this.assertLead(agency.id, dto.leadId),
      this.assertDeal(agency.id, dto.dealId),
      this.assertAppointment(agency.id, dto.appointmentId),
    ]);
    const assignedAgentId = dto.assignedAgentId
      ? await this.resolveAgent(agency.id, dto.assignedAgentId)
      : undefined;
    return this.prisma.task.update({
      where: { id },
      data: {
        ...dto,
        assignedAgentId,
        dueAt: dto.dueAt ? new Date(dto.dueAt) : undefined,
        completedAt:
          dto.status === TaskStatus.COMPLETED
            ? new Date()
            : dto.status
              ? null
              : undefined,
      },
    });
  }

  async listCommissions(userId: string, dto: ListOperationsDto) {
    const { agency } = await this.membership(userId);
    const where: Prisma.CommissionWhereInput = {
      deal: { property: { agencyId: agency.id } },
    };
    const [items, total] = await Promise.all([
      this.prisma.commission.findMany({
        where,
        include: {
          deal: {
            include: {
              property: { select: { reference: true, title: true } },
              contact: true,
            },
          },
          payments: { orderBy: { createdAt: "desc" } },
          agent: {
            include: { user: { select: { firstName: true, lastName: true } } },
          },
        },
        orderBy: { createdAt: "desc" },
        skip: (dto.page - 1) * dto.limit,
        take: dto.limit,
      }),
      this.prisma.commission.count({ where }),
    ]);
    return { items, total, page: dto.page, limit: dto.limit };
  }

  async upsertCommission(
    userId: string,
    dealId: string,
    dto: UpsertCommissionDto,
  ) {
    const { agency } = await this.membership(userId);
    const deal = await this.prisma.deal.findFirst({
      where: { id: dealId, property: { agencyId: agency.id } },
      select: { id: true, agentId: true },
    });
    if (!deal) throw new NotFoundException("Deal not found in your agency");
    const data = {
      ...dto,
      agencyId: agency.id,
      agentId: deal.agentId,
      dueDate: dto.dueDate ? new Date(dto.dueDate) : undefined,
      paidAt: dto.status === "PAID" ? new Date() : undefined,
    };
    return this.prisma.commission.upsert({
      where: { dealId },
      create: { dealId, ...data },
      update: data,
    });
  }

  async addCommissionPayment(
    userId: string,
    commissionId: string,
    dto: CreateCommissionPaymentDto,
  ) {
    const { agency } = await this.membership(userId);
    const commission = await this.prisma.commission.findFirst({
      where: { id: commissionId, deal: { property: { agencyId: agency.id } } },
    });
    if (!commission) throw new NotFoundException("Commission not found");
    return this.prisma.commissionPayment.create({
      data: {
        ...dto,
        commissionId,
        paidAt: dto.paidAt ? new Date(dto.paidAt) : new Date(),
      },
    });
  }

  async listAttendance(userId: string, dto: ListOperationsDto) {
    const { agency } = await this.membership(userId);
    const where = { agencyId: agency.id };
    const [items, total] = await Promise.all([
      this.prisma.attendance.findMany({
        where,
        include: {
          agent: {
            include: {
              user: {
                select: { firstName: true, lastName: true, email: true },
              },
            },
          },
        },
        orderBy: { date: "desc" },
        skip: (dto.page - 1) * dto.limit,
        take: dto.limit,
      }),
      this.prisma.attendance.count({ where }),
    ]);
    return { items, total, page: dto.page, limit: dto.limit };
  }

  async upsertAttendance(userId: string, dto: CreateAttendanceDto) {
    const { agency } = await this.membership(userId);
    const agentId = await this.resolveAgent(agency.id, dto.agentId);
    const date = new Date(`${dto.date.slice(0, 10)}T00:00:00.000Z`);
    const data = {
      agencyId: agency.id,
      agentId: agentId!,
      date,
      clockIn: dto.clockIn ? new Date(dto.clockIn) : undefined,
      clockOut: dto.clockOut ? new Date(dto.clockOut) : undefined,
      status: dto.status,
      leftOffice: dto.leftOffice,
      destination: dto.destination,
      tasksDone: dto.tasksDone,
      notes: dto.notes,
    };
    return this.prisma.attendance.upsert({
      where: { agentId_date: { agentId: agentId!, date } },
      create: data,
      update: data,
    });
  }
}
