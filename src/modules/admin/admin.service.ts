import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import {
  AppointmentStatus,
  AgencyMemberRole,
  AgencyMemberStatus,
  DealStage,
  ExternalRole,
  InvoiceStatus,
  PartnershipStatus,
  PaymentStatus,
  PropertyStatus,
  ReportStatus,
  SubscriptionStatus,
  SupportTicketStatus,
  TaskStatus,
  UserStatus,
  InternalInvitationStatus,
  InternalRole,
  Prisma,
  VerificationStatus,
} from "@prisma/client";
import { randomUUID } from "crypto";
import * as argon2 from "argon2";
import { PrismaService } from "../../prisma/prisma.service";
import { PropertiesService } from "../properties/properties.service";
import { UsersService } from "../users/users.service";
import { MessagesService } from "../messages/messages.service";
import { AdminPropertyQueryDto } from "./dto/admin-property-query.dto";
import {
  AcceptInternalInvitationDto,
  CreateInternalInvitationDto,
  UpdateInternalRoleDto,
  UpdateInternalStatusDto,
} from "./dto/internal-staff.dto";
import { InternalInvitationEmailService } from "./internal-invitation-email.service";
import { ModeratePropertyDto } from "./dto/moderate-property.dto";
import { CreateAdminAgencyDto } from "./dto/create-admin-agency.dto";
import { AdminCrmClientQueryDto } from "./dto/admin-crm-client-query.dto";
import { AdminAuditQueryDto } from "./dto/admin-audit-query.dto";
import {
  AdminCrmFollowUpQueryDto,
  CreateAdminCrmFollowUpDto,
} from "./dto/admin-crm-follow-up.dto";

const DAY_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly propertiesService: PropertiesService,
    private readonly invitationEmail: InternalInvitationEmailService,
    private readonly usersService: UsersService,
    private readonly messagesService: MessagesService,
  ) {}

  private staffSelect = {
    id: true,
    firstName: true,
    lastName: true,
    email: true,
    internalRole: true,
    status: true,
    lastLoginAt: true,
    createdAt: true,
  } as const;

  private async audit(
    actorId: string | null,
    action: string,
    entityType: string,
    entityId: string,
    before: object | null,
    after: object | null,
  ) {
    await this.prisma.auditLog.create({
      data: {
        actorId,
        action,
        entityType,
        entityId,
        before: before ?? Prisma.JsonNull,
        after: after ?? Prisma.JsonNull,
      },
    });
  }

  private async getStaffOrThrow(id: string) {
    const user = await this.prisma.user.findFirst({
      where: { id, isInternal: true, deletedAt: null },
      select: this.staffSelect,
    });
    if (!user) throw new NotFoundException("Internal staff member not found");
    return user;
  }

  private ensureDifferentActor(actorId: string, targetId: string) {
    if (actorId === targetId) {
      throw new ForbiddenException("You cannot change your own staff access");
    }
  }

  private async ensureNotLastActiveSuperAdmin(target: {
    internalRole: InternalRole | null;
    status: UserStatus;
  }) {
    if (
      target.internalRole !== InternalRole.SUPER_ADMIN ||
      target.status !== UserStatus.ACTIVE
    ) {
      return;
    }
    const activeSuperAdmins = await this.prisma.user.count({
      where: {
        isInternal: true,
        internalRole: InternalRole.SUPER_ADMIN,
        status: UserStatus.ACTIVE,
        deletedAt: null,
      },
    });
    if (activeSuperAdmins <= 1) {
      throw new BadRequestException(
        "The final active super-admin cannot be changed or removed",
      );
    }
  }

  async listCrmClients(query: AdminCrmClientQueryDto) {
    const term = query.q?.trim();
    const searchWhere: Prisma.InternalCrmClientWhereInput = term
      ? {
          OR: [
            { fullName: { contains: term, mode: "insensitive" } },
            { email: { contains: term, mode: "insensitive" } },
            { phone: { contains: term } },
            { whatsapp: { contains: term } },
            { company: { contains: term, mode: "insensitive" } },
            { preferredLocation: { contains: term, mode: "insensitive" } },
          ],
        }
      : {};
    const statusWhere: Prisma.InternalCrmClientWhereInput =
      query.status === "ACTIVE"
        ? { archivedAt: null }
        : query.status === "ARCHIVED"
          ? { archivedAt: { not: null } }
          : {};
    const where: Prisma.InternalCrmClientWhereInput = {
      ...searchWhere,
      ...statusWhere,
    };

    const [items, total, active, archived] = await Promise.all([
      this.prisma.internalCrmClient.findMany({
        where,
        orderBy: { updatedAt: "desc" },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.internalCrmClient.count({ where }),
      this.prisma.internalCrmClient.count({
        where: { ...searchWhere, archivedAt: null },
      }),
      this.prisma.internalCrmClient.count({
        where: { ...searchWhere, archivedAt: { not: null } },
      }),
    ]);

    const creatorIds = [...new Set(items.map((item) => item.createdById))];
    const creators = creatorIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: creatorIds } },
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            internalRole: true,
          },
        })
      : [];
    const creatorsById = new Map(
      creators.map((creator) => [creator.id, creator]),
    );

    return {
      items: items.map((item) => ({
        ...item,
        createdBy: creatorsById.get(item.createdById) ?? null,
      })),
      total,
      page: query.page,
      limit: query.limit,
      counts: { all: active + archived, active, archived },
    };
  }

  async listCrmFollowUps(query: AdminCrmFollowUpQueryDto) {
    const term = query.q?.trim();
    const matchingMembers = term
      ? await this.prisma.user.findMany({
          where: {
            isInternal: true,
            OR: [
              { firstName: { contains: term, mode: "insensitive" } },
              { lastName: { contains: term, mode: "insensitive" } },
              { email: { contains: term, mode: "insensitive" } },
            ],
          },
          select: { id: true },
        })
      : [];
    const commonWhere: Prisma.InternalCrmFollowUpWhereInput = {
      ...(query.assigneeId ? { createdById: query.assigneeId } : {}),
      ...(query.type ? { type: query.type } : {}),
      ...(term
        ? {
            OR: [
              { reason: { contains: term, mode: "insensitive" } },
              { result: { contains: term, mode: "insensitive" } },
              { client: { fullName: { contains: term, mode: "insensitive" } } },
              {
                createdById: { in: matchingMembers.map((member) => member.id) },
              },
            ],
          }
        : {}),
    };
    const where: Prisma.InternalCrmFollowUpWhereInput = {
      ...commonWhere,
      ...(query.status ? { status: query.status } : {}),
    };
    const now = new Date();
    const [items, total, all, pending, overdue, completed, postponed] =
      await Promise.all([
        this.prisma.internalCrmFollowUp.findMany({
          where,
          include: {
            client: {
              select: {
                id: true,
                fullName: true,
                phone: true,
                priority: true,
                urgency: true,
              },
            },
            property: { select: { id: true, reference: true, title: true } },
          },
          orderBy: [{ status: "asc" }, { dueAt: "asc" }],
          skip: (query.page - 1) * query.limit,
          take: query.limit,
        }),
        this.prisma.internalCrmFollowUp.count({ where }),
        this.prisma.internalCrmFollowUp.count({ where: commonWhere }),
        this.prisma.internalCrmFollowUp.count({
          where: { ...commonWhere, status: "PENDING" },
        }),
        this.prisma.internalCrmFollowUp.count({
          where: { ...commonWhere, status: "PENDING", dueAt: { lt: now } },
        }),
        this.prisma.internalCrmFollowUp.count({
          where: { ...commonWhere, status: "COMPLETED" },
        }),
        this.prisma.internalCrmFollowUp.count({
          where: { ...commonWhere, status: "POSTPONED" },
        }),
      ]);
    const assigneeIds = [...new Set(items.map((item) => item.createdById))];
    const assignees = assigneeIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: assigneeIds } },
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            internalRole: true,
          },
        })
      : [];
    const assigneesById = new Map(
      assignees.map((assignee) => [assignee.id, assignee]),
    );
    return {
      items: items.map((item) => ({
        ...item,
        assignee: assigneesById.get(item.createdById) ?? null,
      })),
      total,
      page: query.page,
      limit: query.limit,
      counts: { all, pending, overdue, completed, postponed },
    };
  }

  async getCrmFollowUpOptions() {
    const [members, clients, properties] = await Promise.all([
      this.prisma.user.findMany({
        where: {
          isInternal: true,
          status: UserStatus.ACTIVE,
          deletedAt: null,
          internalRole: {
            in: [
              InternalRole.MANAGER,
              InternalRole.MODERATOR,
              InternalRole.FINANCE,
            ],
          },
        },
        orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          internalRole: true,
        },
      }),
      this.prisma.internalCrmClient.findMany({
        where: { archivedAt: null },
        orderBy: { fullName: "asc" },
        take: 500,
        select: { id: true, fullName: true, phone: true, createdById: true },
      }),
      this.prisma.property.findMany({
        where: { status: { not: PropertyStatus.ARCHIVED } },
        orderBy: { updatedAt: "desc" },
        take: 500,
        select: { id: true, reference: true, title: true },
      }),
    ]);
    return { members, clients, properties };
  }

  async createCrmFollowUp(actorId: string, dto: CreateAdminCrmFollowUpDto) {
    const [assignee, client, property] = await Promise.all([
      this.prisma.user.findFirst({
        where: {
          id: dto.assigneeId,
          isInternal: true,
          status: UserStatus.ACTIVE,
          deletedAt: null,
          internalRole: {
            in: [
              InternalRole.MANAGER,
              InternalRole.MODERATOR,
              InternalRole.FINANCE,
            ],
          },
        },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          internalRole: true,
        },
      }),
      this.prisma.internalCrmClient.findFirst({
        where: { id: dto.clientId, archivedAt: null },
        select: { id: true, fullName: true },
      }),
      dto.propertyId
        ? this.prisma.property.findUnique({
            where: { id: dto.propertyId },
            select: { id: true, reference: true, title: true },
          })
        : Promise.resolve(null),
    ]);
    if (!assignee)
      throw new BadRequestException("The selected CRM member is not active");
    if (!client) throw new NotFoundException("CRM client not found");
    if (dto.propertyId && !property)
      throw new NotFoundException("Property not found");

    const followUp = await this.prisma.$transaction(async (tx) => {
      const created = await tx.internalCrmFollowUp.create({
        data: {
          clientId: client.id,
          propertyId: property?.id ?? null,
          createdById: assignee.id,
          type: dto.type,
          status: "PENDING",
          reason: dto.reason.trim(),
          dueAt: new Date(dto.dueAt),
        },
        include: {
          client: {
            select: {
              id: true,
              fullName: true,
              phone: true,
              priority: true,
              urgency: true,
            },
          },
          property: { select: { id: true, reference: true, title: true } },
        },
      });
      await tx.notification.create({
        data: {
          userId: assignee.id,
          event: "CRM_FOLLOW_UP_ASSIGNED",
          channel: "INTERNAL",
          payload: {
            followUpId: created.id,
            clientName: client.fullName,
            reason: created.reason,
            dueAt: created.dueAt.toISOString(),
          },
        },
      });
      return created;
    });
    await this.audit(
      actorId,
      "ADMIN_ASSIGN_CRM_FOLLOW_UP",
      "CRM",
      followUp.id,
      null,
      {
        assignee: [assignee.firstName, assignee.lastName]
          .filter(Boolean)
          .join(" "),
        client: client.fullName,
        reason: followUp.reason,
        dueAt: followUp.dueAt,
      },
    );
    return { ...followUp, assignee };
  }

  async listStaff() {
    const [members, invitations] = await Promise.all([
      this.prisma.user.findMany({
        where: { isInternal: true, deletedAt: null },
        orderBy: [{ status: "asc" }, { createdAt: "asc" }],
        select: this.staffSelect,
      }),
      this.prisma.internalInvitation.findMany({
        where: { status: InternalInvitationStatus.PENDING },
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          email: true,
          role: true,
          status: true,
          expiresAt: true,
          createdAt: true,
          invitedBy: {
            select: { id: true, firstName: true, lastName: true },
          },
        },
      }),
    ]);
    return { members, invitations };
  }

  async inviteStaff(actorId: string, dto: CreateInternalInvitationDto) {
    const email = dto.email.trim().toLowerCase();
    const existingUser = await this.prisma.user.findUnique({
      where: { email },
    });
    if (existingUser) {
      throw new ConflictException("An account already uses this email address");
    }
    const pending = await this.prisma.internalInvitation.findFirst({
      where: { email, status: InternalInvitationStatus.PENDING },
    });
    if (pending) {
      throw new ConflictException(
        "A pending invitation already exists for this email",
      );
    }

    const invitation = await this.prisma.internalInvitation.create({
      data: {
        email,
        role: dto.role,
        token: randomUUID(),
        invitedById: actorId,
        expiresAt: new Date(Date.now() + 7 * DAY_MS),
      },
    });
    try {
      await this.invitationEmail.sendInvitation(invitation);
    } catch (error) {
      await this.prisma.internalInvitation.delete({
        where: { id: invitation.id },
      });
      throw error;
    }
    await this.audit(
      actorId,
      "INVITE",
      "InternalInvitation",
      invitation.id,
      null,
      {
        email: invitation.email,
        role: invitation.role,
        status: invitation.status,
        expiresAt: invitation.expiresAt,
      },
    );
    const { token: _token, ...safeInvitation } = invitation;
    return safeInvitation;
  }

  async resendStaffInvitation(actorId: string, id: string) {
    const invitation = await this.prisma.internalInvitation.findFirst({
      where: { id, status: InternalInvitationStatus.PENDING },
    });
    if (!invitation)
      throw new NotFoundException("Pending invitation not found");
    const token = randomUUID();
    const expiresAt = new Date(Date.now() + 7 * DAY_MS);
    await this.invitationEmail.sendInvitation({
      email: invitation.email,
      role: invitation.role,
      token,
    });
    const updated = await this.prisma.internalInvitation.update({
      where: { id },
      data: { token, expiresAt },
    });
    await this.audit(actorId, "RESEND", "InternalInvitation", id, null, {
      email: updated.email,
      role: updated.role,
      expiresAt: updated.expiresAt,
    });
    const { token: _token, ...safeInvitation } = updated;
    return safeInvitation;
  }

  async revokeStaffInvitation(actorId: string, id: string) {
    const invitation = await this.prisma.internalInvitation.findFirst({
      where: { id, status: InternalInvitationStatus.PENDING },
    });
    if (!invitation)
      throw new NotFoundException("Pending invitation not found");
    const updated = await this.prisma.internalInvitation.update({
      where: { id },
      data: { status: InternalInvitationStatus.REVOKED },
    });
    await this.audit(
      actorId,
      "REVOKE",
      "InternalInvitation",
      id,
      {
        status: invitation.status,
      },
      { status: updated.status },
    );
    return { id, status: updated.status };
  }

  async getStaffInvitation(token: string) {
    const invitation = await this.prisma.internalInvitation.findUnique({
      where: { token },
      select: {
        id: true,
        email: true,
        role: true,
        status: true,
        expiresAt: true,
      },
    });
    if (!invitation || invitation.status !== InternalInvitationStatus.PENDING) {
      throw new NotFoundException("Pending invitation not found");
    }
    if (invitation.expiresAt <= new Date()) {
      await this.prisma.internalInvitation.update({
        where: { id: invitation.id },
        data: { status: InternalInvitationStatus.EXPIRED },
      });
      throw new BadRequestException("This invitation has expired");
    }
    return invitation;
  }

  async acceptStaffInvitation(token: string, dto: AcceptInternalInvitationDto) {
    const invitation = await this.getStaffInvitation(token);
    const existingUser = await this.prisma.user.findUnique({
      where: { email: invitation.email },
    });
    if (existingUser) {
      throw new ConflictException("An account already uses this email address");
    }

    const passwordHash = await argon2.hash(dto.password);
    const user = await this.prisma.$transaction(async (tx) => {
      const accepted = await tx.internalInvitation.updateMany({
        where: {
          id: invitation.id,
          status: InternalInvitationStatus.PENDING,
          expiresAt: { gt: new Date() },
        },
        data: {
          status: InternalInvitationStatus.ACCEPTED,
          acceptedAt: new Date(),
        },
      });
      if (accepted.count !== 1) {
        throw new BadRequestException("This invitation is no longer valid");
      }
      return tx.user.create({
        data: {
          email: invitation.email,
          firstName: dto.firstName.trim(),
          lastName: dto.lastName.trim(),
          passwordHash,
          isInternal: true,
          internalRole: invitation.role,
          status: UserStatus.ACTIVE,
        },
        select: this.staffSelect,
      });
    });
    await this.audit(
      null,
      "ACCEPT",
      "InternalInvitation",
      invitation.id,
      null,
      {
        userId: user.id,
        role: user.internalRole,
      },
    );
    return user;
  }

  async updateStaffRole(
    actorId: string,
    id: string,
    dto: UpdateInternalRoleDto,
  ) {
    this.ensureDifferentActor(actorId, id);
    const target = await this.getStaffOrThrow(id);
    if (
      target.internalRole === InternalRole.SUPER_ADMIN &&
      dto.role !== InternalRole.SUPER_ADMIN
    ) {
      await this.ensureNotLastActiveSuperAdmin(target);
    }
    const updated = await this.prisma.user.update({
      where: { id },
      data: { internalRole: dto.role },
      select: this.staffSelect,
    });
    await this.prisma.session.updateMany({
      where: { userId: id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await this.audit(
      actorId,
      "ROLE_CHANGE",
      "User",
      id,
      {
        internalRole: target.internalRole,
      },
      { internalRole: updated.internalRole },
    );
    return updated;
  }

  async updateStaffStatus(
    actorId: string,
    id: string,
    dto: UpdateInternalStatusDto,
  ) {
    this.ensureDifferentActor(actorId, id);
    if (
      dto.status !== UserStatus.ACTIVE &&
      dto.status !== UserStatus.SUSPENDED
    ) {
      throw new BadRequestException(
        "Internal staff status must be ACTIVE or SUSPENDED",
      );
    }
    const target = await this.getStaffOrThrow(id);
    if (dto.status === UserStatus.SUSPENDED) {
      await this.ensureNotLastActiveSuperAdmin(target);
    }
    const updated = await this.prisma.user.update({
      where: { id },
      data: { status: dto.status },
      select: this.staffSelect,
    });
    if (dto.status === UserStatus.SUSPENDED) {
      await this.prisma.session.updateMany({
        where: { userId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    await this.audit(
      actorId,
      "STATUS_CHANGE",
      "User",
      id,
      {
        status: target.status,
      },
      { status: updated.status },
    );
    return updated;
  }

  async removeStaff(actorId: string, id: string) {
    this.ensureDifferentActor(actorId, id);
    const target = await this.getStaffOrThrow(id);
    await this.ensureNotLastActiveSuperAdmin(target);
    // Keep the user row for audit/history references, but anonymize contact
    // data using the same convention as regular deleted accounts.
    const anonymizedEmail = `deleted-${id}@deleted.local`;
    const anonymizedPhone = `0000000000-${id}`;
    const removed = await this.prisma.$transaction(async (tx) => {
      await tx.session.updateMany({
        where: { userId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      return tx.user.update({
        where: { id },
        data: {
          status: UserStatus.DELETED,
          deletedAt: new Date(),
          email: anonymizedEmail,
          phone: anonymizedPhone,
          isInternal: false,
          internalRole: null,
        },
        select: { id: true, status: true, deletedAt: true, email: true },
      });
    });
    await this.audit(actorId, "REMOVE_STAFF", "User", id, target, removed);
    return removed;
  }

  async listUsers(q?: string, role?: string) {
    const where: any = { deletedAt: null };
    if (q?.trim()) {
      where.OR = [
        { firstName: { contains: q.trim(), mode: "insensitive" } },
        { lastName: { contains: q.trim(), mode: "insensitive" } },
        { email: { contains: q.trim(), mode: "insensitive" } },
        { phone: { contains: q.trim(), mode: "insensitive" } },
      ];
    }
    if (role?.trim()) where.roles = { some: { role: role.trim() } };
    return this.prisma.user.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 200,
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        phone: true,
        status: true,
        isInternal: true,
        internalRole: true,
        createdAt: true,
        roles: { select: { role: true } },
      },
    });
  }

  async listPromoterRequests(status?: string) {
    const verificationStatus = status?.trim();
    if (
      verificationStatus &&
      !Object.values(VerificationStatus).includes(
        verificationStatus as VerificationStatus,
      )
    ) {
      throw new BadRequestException("Invalid promoter request status");
    }
    return this.prisma.promoter.findMany({
      where: verificationStatus
        ? { verificationStatus: verificationStatus as VerificationStatus }
        : {},
      orderBy: { createdAt: "desc" },
      take: 200,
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
    });
  }

  async approvePromoterRequest(userId: string, actorId: string) {
    const result = await this.usersService.assignRole(
      userId,
      ExternalRole.PROMOTER,
    );
    await this.audit(
      actorId,
      "APPROVE_PROMOTER_REQUEST",
      "Promoter",
      userId,
      null,
      {
        verificationStatus: VerificationStatus.VERIFIED,
      },
    );
    return result;
  }

  async rejectPromoterRequest(userId: string, actorId: string) {
    const promoter = await this.prisma.promoter.findUnique({
      where: { userId },
    });
    if (!promoter) throw new NotFoundException("Promoter request not found");
    const updated = await this.prisma.promoter.update({
      where: { userId },
      data: { verificationStatus: VerificationStatus.REJECTED },
    });
    await this.audit(
      actorId,
      "REJECT_PROMOTER_REQUEST",
      "Promoter",
      promoter.id,
      { verificationStatus: promoter.verificationStatus },
      { verificationStatus: updated.verificationStatus },
    );
    return updated;
  }

  async sendPromoterMessage(
    actorId: string,
    promoterUserId: string,
    dto: { content: string },
  ) {
    const promoter = await this.prisma.promoter.findUnique({
      where: { userId: promoterUserId },
      select: { id: true },
    });
    if (!promoter) throw new NotFoundException("Promoter request not found");

    const conversation = await this.messagesService.createConversation(
      actorId,
      {
        participantId: promoterUserId,
        message: dto.content.trim(),
      },
    );
    await this.audit(
      actorId,
      "MESSAGE_PROMOTER",
      "Promoter",
      promoter.id,
      null,
      {
        conversationId: conversation.id,
      },
    );
    return conversation;
  }

  async listCommissionnaireRequests(status?: string) {
    const verificationStatus = status?.trim();
    if (
      verificationStatus &&
      !Object.values(VerificationStatus).includes(
        verificationStatus as VerificationStatus,
      )
    ) {
      throw new BadRequestException("Invalid commissionnaire request status");
    }
    return this.prisma.commissionnaire.findMany({
      where: verificationStatus
        ? { verificationStatus: verificationStatus as VerificationStatus }
        : {},
      orderBy: { createdAt: "desc" },
      take: 200,
      include: {
        user: {
          select: { id: true, firstName: true, lastName: true, email: true, phone: true },
        },
      },
    });
  }

  async approveCommissionnaireRequest(userId: string, actorId: string) {
    const request = await this.prisma.commissionnaire.findUnique({ where: { userId } });
    if (!request) throw new NotFoundException("Commissionnaire request not found");
    const updated = await this.prisma.commissionnaire.update({
      where: { userId },
      data: { verificationStatus: VerificationStatus.VERIFIED },
    });
    await this.audit(actorId, "APPROVE_COMMISSIONNAIRE_REQUEST", "Commissionnaire", request.id, { verificationStatus: request.verificationStatus }, { verificationStatus: updated.verificationStatus });
    return updated;
  }

  async rejectCommissionnaireRequest(userId: string, actorId: string) {
    const request = await this.prisma.commissionnaire.findUnique({ where: { userId } });
    if (!request) throw new NotFoundException("Commissionnaire request not found");
    const updated = await this.prisma.commissionnaire.update({
      where: { userId },
      data: { verificationStatus: VerificationStatus.REJECTED },
    });
    await this.audit(actorId, "REJECT_COMMISSIONNAIRE_REQUEST", "Commissionnaire", request.id, { verificationStatus: request.verificationStatus }, { verificationStatus: updated.verificationStatus });
    return updated;
  }

  async listAgencies() {
    return this.prisma.agency.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        subscription: { include: { plan: true } },
        _count: { select: { agents: true, properties: true, members: true } },
      },
    });
  }

  async createAgency(actorId: string, dto: CreateAdminAgencyDto) {
    const email = dto.email?.trim().toLowerCase() || null;
    const phone = dto.phone?.trim() || null;
    if (!email && !phone)
      throw new BadRequestException("An email or phone number is required");
    const duplicate = await this.prisma.user.findFirst({
      where: {
        OR: [...(email ? [{ email }] : []), ...(phone ? [{ phone }] : [])],
      },
      select: { id: true },
    });
    if (duplicate)
      throw new ConflictException(
        "A user already uses this email or phone number",
      );

    const passwordHash = await argon2.hash(dto.password);
    const agency = await this.prisma.$transaction(async (tx) => {
      const createdAgency = await tx.agency.create({
        data: {
          name: dto.agencyName.trim(),
          rccm: dto.rccm?.trim() || null,
          address: dto.address?.trim() || null,
          publicPhone: dto.publicPhone?.trim() || phone,
          publicEmail: dto.publicEmail?.trim().toLowerCase() || email,
          verificationStatus: VerificationStatus.VERIFIED,
          partnershipStatus: PartnershipStatus.ACCEPTED,
          zones: [],
        },
      });
      const user = await tx.user.create({
        data: {
          firstName: dto.firstName.trim(),
          lastName: dto.lastName.trim(),
          email,
          phone,
          passwordHash,
          status: UserStatus.ACTIVE,
          roles: { create: { role: ExternalRole.AGENT } },
          agentProfile: {
            create: {
              agencyId: createdAgency.id,
              verificationStatus: VerificationStatus.VERIFIED,
              specialties: [],
              languages: [],
            },
          },
        },
      });
      await tx.agencyMember.create({
        data: {
          agencyId: createdAgency.id,
          userId: user.id,
          role: AgencyMemberRole.ADMIN,
          status: AgencyMemberStatus.ACTIVE,
        },
      });
      return createdAgency;
    });
    await this.audit(
      actorId,
      "CREATE_VERIFIED_AGENCY",
      "Agency",
      agency.id,
      null,
      {
        name: agency.name,
        verificationStatus: agency.verificationStatus,
        partnershipStatus: agency.partnershipStatus,
      },
    );
    return this.prisma.agency.findUnique({
      where: { id: agency.id },
      include: {
        subscription: { include: { plan: true } },
        _count: { select: { agents: true, properties: true, members: true } },
      },
    });
  }

  async listAudit(query: AdminAuditQueryDto = new AdminAuditQueryDto()) {
    const term = query.q?.trim();
    const scopeWhere: Prisma.AuditLogWhereInput =
      query.scope === "CRM"
        ? { OR: [{ entityType: "CRM" }, { action: { startsWith: "CRM" } }] }
        : {};
    const categoryTerms: Record<string, string[]> = {
      CLIENT: ["/clients", "CRM_CLIENT"],
      NOTE: ["/notes", "CRM_NOTE"],
      FOLLOW_UP: ["/follow-ups", "CRM_FOLLOW"],
      PROPERTY: ["/properties", "CRM_PROPERTY", "moderation"],
      OWNER: ["/owners", "CRM_OWNER"],
    };
    const categoryWhere: Prisma.AuditLogWhereInput =
      query.category !== "ALL"
        ? {
            OR: (categoryTerms[query.category] ?? []).map((term) => ({
              action: { contains: term, mode: "insensitive" },
            })),
          }
        : {};
    const periodStart =
      query.period === "TODAY"
        ? new Date(new Date().setHours(0, 0, 0, 0))
        : query.period === "7D"
          ? new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)
          : query.period === "30D"
            ? new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
            : null;
    const where: Prisma.AuditLogWhereInput = {
      AND: [
        scopeWhere,
        categoryWhere,
        periodStart ? { createdAt: { gte: periodStart } } : {},
        term
          ? {
              OR: [
                { action: { contains: term, mode: "insensitive" } },
                { entityType: { contains: term, mode: "insensitive" } },
                { entityId: { contains: term, mode: "insensitive" } },
                {
                  actor: { firstName: { contains: term, mode: "insensitive" } },
                },
                {
                  actor: { lastName: { contains: term, mode: "insensitive" } },
                },
                { actor: { email: { contains: term, mode: "insensitive" } } },
              ],
            }
          : {},
      ],
    };
    const [items, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        include: {
          actor: {
            select: {
              firstName: true,
              lastName: true,
              email: true,
              internalRole: true,
            },
          },
        },
      }),
      this.prisma.auditLog.count({ where }),
    ]);
    return { items, total, page: query.page, limit: query.limit };
  }

  async listSupport() {
    return this.prisma.supportTicket.findMany({
      orderBy: { createdAt: "desc" },
      take: 200,
      include: {
        user: {
          select: { firstName: true, lastName: true, email: true, phone: true },
        },
      },
    });
  }

  async listReports() {
    return this.prisma.propertyReport.findMany({
      orderBy: { createdAt: "desc" },
      take: 200,
      include: {
        property: { select: { id: true, reference: true, title: true } },
        reporter: { select: { firstName: true, lastName: true, email: true } },
      },
    });
  }

  async listContent() {
    return this.prisma.contentPage.findMany({
      orderBy: { updatedAt: "desc" },
      take: 200,
    });
  }

  async listTasks() {
    return this.prisma.task.findMany({
      orderBy: [{ dueAt: "asc" }, { createdAt: "desc" }],
      take: 200,
      include: {
        agency: { select: { name: true } },
        assignedAgent: {
          include: { user: { select: { firstName: true, lastName: true } } },
        },
      },
    });
  }

  async listModerationHistory() {
    return this.prisma.propertyStatusHistory.findMany({
      orderBy: { changedAt: "desc" },
      take: 200,
      include: { property: { select: { reference: true, title: true } } },
    });
  }

  async listProperties(query: AdminPropertyQueryDto) {
    const status = query.status ?? PropertyStatus.PENDING_VERIFICATION;
    const where = { status };
    const [items, total] = await Promise.all([
      this.prisma.property.findMany({
        where,
        orderBy: { createdAt: "asc" },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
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
          submissionAuthorization: {
            select: {
              fullName: true,
              agencyName: true,
              phone: true,
              email: true,
              role: true,
              marketingChannels: true,
              publicBuildingNameAllowed: true,
              addressVisibility: true,
              declarationAccepted: true,
              declarationVersion: true,
              acceptedAt: true,
              submittedById: true,
            },
          },
          statusHistory: { orderBy: { changedAt: "desc" }, take: 10 },
        },
      }),
      this.prisma.property.count({ where }),
    ]);
    return { items, total, page: query.page, limit: query.limit };
  }

  async assignPropertyModeration(
    id: string,
    actorId: string,
    assigneeId: string | null,
  ) {
    const property = await this.prisma.property.findUnique({
      where: { id },
      select: { id: true, status: true, moderationAssigneeId: true },
    });
    if (!property) throw new NotFoundException("Property not found");
    if (assigneeId) {
      const assignee = await this.prisma.user.findFirst({
        where: {
          id: assigneeId,
          isInternal: true,
          status: UserStatus.ACTIVE,
          deletedAt: null,
          internalRole: {
            in: [
              InternalRole.MANAGER,
              InternalRole.MODERATOR,
              InternalRole.ADMIN,
              InternalRole.SUPER_ADMIN,
            ],
          },
        },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          internalRole: true,
        },
      });
      if (!assignee)
        throw new BadRequestException(
          "The assignee must be an active internal CRM member",
        );
    }
    const updated = await this.prisma.property.update({
      where: { id },
      data: { moderationAssigneeId: assigneeId },
      select: {
        id: true,
        moderationAssigneeId: true,
        moderationAssignee: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            internalRole: true,
          },
        },
      },
    });
    await this.audit(
      actorId,
      assigneeId ? "ASSIGN_MODERATION" : "UNASSIGN_MODERATION",
      "Property",
      id,
      { moderationAssigneeId: property.moderationAssigneeId },
      { moderationAssigneeId: assigneeId },
    );
    return updated;
  }

  async getProperty(id: string) {
    return this.prisma.property.findUniqueOrThrow({
      where: { id },
      include: {
        media: { orderBy: { order: "asc" } },
        documents: { orderBy: { uploadedAt: "asc" } },
        owner: { include: { user: true } },
        agency: true,
        agent: { include: { user: true } },
        submissionAuthorization: {
          select: {
            fullName: true,
            agencyName: true,
            phone: true,
            email: true,
            role: true,
            marketingChannels: true,
            publicBuildingNameAllowed: true,
            addressVisibility: true,
            declarationAccepted: true,
            declarationVersion: true,
            acceptedAt: true,
            submittedById: true,
          },
        },
        statusHistory: { orderBy: { changedAt: "desc" } },
      },
    });
  }

  async moderateProperty(
    id: string,
    actorId: string,
    dto: ModeratePropertyDto,
  ) {
    const property = await this.getProperty(id);
    if (dto.status !== PropertyStatus.PUBLISHED && !dto.reason?.trim()) {
      throw new BadRequestException(
        "A reason is required when requesting corrections or rejecting a property",
      );
    }
    let updatedId = property.id;

    if (dto.status === PropertyStatus.PUBLISHED) {
      if (property.status !== PropertyStatus.UNDER_REVIEW) {
        await this.propertiesService.changeStatus(id, actorId, {
          status: PropertyStatus.UNDER_REVIEW,
          reason: "Prise en charge par la modération",
        });
      }
      await this.propertiesService.changeStatus(id, actorId, {
        status: PropertyStatus.APPROVED,
        reason: dto.reason ?? "Annonce approuvée par la modération",
      });
      const published = await this.propertiesService.changeStatus(id, actorId, {
        status: PropertyStatus.PUBLISHED,
        reason: dto.reason ?? "Annonce publiée après approbation",
      });
      updatedId = published.id;
    } else {
      const updated = await this.propertiesService.changeStatus(
        id,
        actorId,
        dto,
      );
      updatedId = updated.id;
    }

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

    await this.prisma.property.update({
      where: { id },
      data: { moderationAssigneeId: null },
    });

    return this.getProperty(updatedId);
  }

  async getDashboard(requestedDays?: string) {
    const parsedDays = Number.parseInt(requestedDays ?? "30", 10);
    const days = Number.isFinite(parsedDays)
      ? Math.min(Math.max(parsedDays, 1), 365)
      : 30;
    const now = new Date();
    const from = new Date(now.getTime() - days * DAY_MS);
    const tenWeeksAgo = new Date(now.getTime() - 70 * DAY_MS);
    const contractWarningDate = new Date(now.getTime() + 45 * DAY_MS);

    const [
      totalProperties,
      activeProperties,
      pendingProperties,
      suspendedProperties,
      duplicateProperties,
      publishedThisPeriod,
      publishedForTrend,
      verifiedDurations,
      totalUsers,
      activeUsers,
      newUsers,
      internalUsers,
      totalAgencies,
      activeAgencies,
      pendingAgencies,
      expiringAgencies,
      leads,
      appointments,
      completedAppointments,
      wonDeals,
      openReports,
      overdueTasks,
      openTickets,
      overdueTickets,
      paidPayments,
      pendingInvoices,
      recentPendingProperties,
      recentReports,
      recentTickets,
      recentPartnershipRequests,
      recentAudit,
    ] = await Promise.all([
      this.prisma.property.count(),
      this.prisma.property.count({
        where: {
          status: {
            in: [
              PropertyStatus.APPROVED,
              PropertyStatus.PUBLISHED,
              PropertyStatus.OPTIONED,
            ],
          },
        },
      }),
      this.prisma.property.count({
        where: {
          status: {
            in: [
              PropertyStatus.PENDING_VERIFICATION,
              PropertyStatus.PENDING_DOCUMENTS,
              PropertyStatus.PENDING_MANDATE,
              PropertyStatus.UNDER_REVIEW,
              PropertyStatus.CORRECTION_REQUESTED,
            ],
          },
        },
      }),
      this.prisma.property.count({
        where: { status: PropertyStatus.SUSPENDED },
      }),
      this.prisma.property.count({ where: { duplicateOfId: { not: null } } }),
      this.prisma.property.count({ where: { publishedAt: { gte: from } } }),
      this.prisma.property.findMany({
        where: { publishedAt: { gte: tenWeeksAgo } },
        select: { publishedAt: true },
      }),
      this.prisma.property.findMany({
        where: { verifiedAt: { not: null } },
        select: { createdAt: true, verifiedAt: true },
        take: 500,
        orderBy: { verifiedAt: "desc" },
      }),
      this.prisma.user.count({ where: { deletedAt: null } }),
      this.prisma.user.count({
        where: { status: UserStatus.ACTIVE, deletedAt: null },
      }),
      this.prisma.user.count({
        where: { createdAt: { gte: from }, deletedAt: null },
      }),
      this.prisma.user.count({ where: { isInternal: true, deletedAt: null } }),
      this.prisma.agency.count(),
      this.prisma.agency.count({
        where: {
          partnershipStatus: PartnershipStatus.ACCEPTED,
          subscription: {
            status: {
              in: [SubscriptionStatus.ACTIVE, SubscriptionStatus.TRIAL],
            },
          },
        },
      }),
      this.prisma.agency.count({
        where: { partnershipStatus: PartnershipStatus.PENDING },
      }),
      this.prisma.agency.count({
        where: { contractEndDate: { gte: now, lte: contractWarningDate } },
      }),
      this.prisma.lead.count({
        where: { createdAt: { gte: from }, isArchived: false },
      }),
      this.prisma.appointment.count({ where: { createdAt: { gte: from } } }),
      this.prisma.appointment.count({
        where: {
          createdAt: { gte: from },
          status: AppointmentStatus.COMPLETED,
        },
      }),
      this.prisma.deal.count({
        where: { closedAt: { gte: from }, stage: DealStage.WON },
      }),
      this.prisma.propertyReport.count({
        where: { status: ReportStatus.OPEN },
      }),
      this.prisma.task.count({
        where: {
          dueAt: { lt: now },
          status: { in: [TaskStatus.PENDING, TaskStatus.IN_PROGRESS] },
        },
      }),
      this.prisma.supportTicket.count({
        where: {
          status: {
            in: [SupportTicketStatus.OPEN, SupportTicketStatus.IN_PROGRESS],
          },
        },
      }),
      this.prisma.supportTicket.count({
        where: {
          slaDueAt: { lt: now },
          status: {
            in: [SupportTicketStatus.OPEN, SupportTicketStatus.IN_PROGRESS],
          },
        },
      }),
      this.prisma.payment.findMany({
        where: { status: PaymentStatus.PAID, paidAt: { gte: from } },
        select: { amount: true, currency: true },
      }),
      this.prisma.invoice.count({
        where: {
          status: { in: [InvoiceStatus.PENDING, InvoiceStatus.OVERDUE] },
        },
      }),
      this.prisma.property.findMany({
        where: {
          status: {
            in: [
              PropertyStatus.PENDING_VERIFICATION,
              PropertyStatus.PENDING_DOCUMENTS,
              PropertyStatus.UNDER_REVIEW,
            ],
          },
        },
        select: {
          id: true,
          reference: true,
          title: true,
          status: true,
          createdAt: true,
        },
        orderBy: { createdAt: "asc" },
        take: 5,
      }),
      this.prisma.propertyReport.findMany({
        where: { status: ReportStatus.OPEN },
        select: {
          id: true,
          reason: true,
          comment: true,
          createdAt: true,
          property: { select: { id: true, reference: true, title: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 5,
      }),
      this.prisma.supportTicket.findMany({
        where: {
          status: {
            in: [SupportTicketStatus.OPEN, SupportTicketStatus.IN_PROGRESS],
          },
        },
        select: {
          id: true,
          subject: true,
          category: true,
          status: true,
          slaDueAt: true,
          createdAt: true,
        },
        orderBy: { createdAt: "desc" },
        take: 5,
      }),
      this.prisma.agency.findMany({
        where: {
          partnershipStatus: {
            in: [
              PartnershipStatus.PENDING,
              PartnershipStatus.COMPLEMENT_REQUESTED,
            ],
          },
        },
        select: {
          id: true,
          name: true,
          partnershipStatus: true,
          createdAt: true,
        },
        orderBy: { createdAt: "asc" },
        take: 5,
      }),
      this.prisma.auditLog.findMany({
        select: {
          id: true,
          action: true,
          entityType: true,
          entityId: true,
          createdAt: true,
          actor: {
            select: { id: true, firstName: true, lastName: true, email: true },
          },
        },
        orderBy: { createdAt: "desc" },
        take: 10,
      }),
    ]);

    const revenue = paidPayments.reduce(
      (totals, payment) => {
        totals[payment.currency] += Number(payment.amount);
        return totals;
      },
      { USD: 0, CDF: 0 },
    );

    const averageValidationHours = verifiedDurations.length
      ? verifiedDurations.reduce((sum, property) => {
          return (
            sum +
            ((property.verifiedAt?.getTime() ?? property.createdAt.getTime()) -
              property.createdAt.getTime()) /
              3_600_000
          );
        }, 0) / verifiedDurations.length
      : 0;

    const weeklyPublications = Array.from({ length: 10 }, (_, index) => {
      const start = new Date(tenWeeksAgo.getTime() + index * 7 * DAY_MS);
      const end = new Date(start.getTime() + 7 * DAY_MS);
      return {
        week: `S${index + 1}`,
        from: start.toISOString(),
        count: publishedForTrend.filter((property) => {
          const publishedAt = property.publishedAt?.getTime();
          return (
            publishedAt != null &&
            publishedAt >= start.getTime() &&
            publishedAt < end.getTime()
          );
        }).length,
      };
    });

    return {
      generatedAt: now.toISOString(),
      period: { days, from: from.toISOString(), to: now.toISOString() },
      properties: {
        total: totalProperties,
        active: activeProperties,
        pending: pendingProperties,
        suspended: suspendedProperties,
        duplicates: duplicateProperties,
        publishedThisPeriod,
        averageValidationHours: Math.round(averageValidationHours * 10) / 10,
      },
      users: {
        total: totalUsers,
        active: activeUsers,
        newThisPeriod: newUsers,
        internal: internalUsers,
      },
      agencies: {
        total: totalAgencies,
        active: activeAgencies,
        pending: pendingAgencies,
        expiringSoon: expiringAgencies,
      },
      crm: {
        leads: leads,
        appointments,
        completedAppointments,
        wonDeals,
        conversionRate:
          leads > 0 ? Math.round((wonDeals / leads) * 1000) / 10 : 0,
      },
      operations: { openReports, overdueTasks, openTickets, overdueTickets },
      finance: { revenue, pendingInvoices },
      weeklyPublications,
      attention: {
        pendingProperties: recentPendingProperties,
        reports: recentReports,
        supportTickets: recentTickets,
        partnershipRequests: recentPartnershipRequests,
      },
      recentActivity: recentAudit,
    };
  }
}
