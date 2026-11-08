import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from "@nestjs/common";
import {
  AppointmentStatus,
  InternalRole,
  PropertyStatus,
  UserStatus,
} from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { CrmService } from "../crm/crm.service";
import { redactRelatedPropertyPrice } from "../properties/property-pricing";

const propertyInclude = {
  media: {
    where: { type: "PHOTO" },
    orderBy: { order: "asc" as const },
    take: 1,
  },
  agency: { select: { id: true, name: true } },
};

const adminAppointmentInclude = {
  client: {
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      phone: true,
    },
  },
  property: {
    select: {
      id: true,
      reference: true,
      title: true,
      city: true,
      commune: true,
      agency: { select: { id: true, name: true } },
      media: {
        where: { type: "PHOTO" as const },
        orderBy: { order: "asc" as const },
        take: 1,
        select: { id: true, url: true },
      },
    },
  },
  assignedInternalUser: {
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      internalRole: true,
    },
  },
};

@Injectable()
export class AppointmentsService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly crm?: CrmService,
  ) {}

  async findForClient(clientId: string) {
    const appointments = await this.prisma.appointment.findMany({
      where: { clientId },
      include: { property: { include: propertyInclude } },
      orderBy: { requestedSlot: "desc" },
    });
    return appointments.map(redactRelatedPropertyPrice);
  }

  findForCrmMember(userId: string) {
    return this.prisma.appointment.findMany({
      where: {
        assignedInternalUserId: userId,
        status: {
          in: [AppointmentStatus.REQUESTED, AppointmentStatus.RESCHEDULED],
        },
      },
      include: adminAppointmentInclude,
      orderBy: { requestedSlot: "asc" },
    });
  }

  async confirmForCrmMember(userId: string, appointmentId: string) {
    const appointment = await this.prisma.appointment.findFirst({
      where: {
        id: appointmentId,
        assignedInternalUserId: userId,
        status: {
          in: [AppointmentStatus.REQUESTED, AppointmentStatus.RESCHEDULED],
        },
      },
    });
    if (!appointment)
      throw new NotFoundException("Assigned visit request not found");

    return this.prisma.appointment.update({
      where: { id: appointmentId },
      data: {
        status: AppointmentStatus.CONFIRMED,
        confirmedSlot: appointment.confirmedSlot ?? appointment.requestedSlot,
      },
      include: adminAppointmentInclude,
    });
  }

  async findAllForAdmin(status?: AppointmentStatus) {
    const [items, total, requested] = await Promise.all([
      this.prisma.appointment.findMany({
        where: status ? { status } : undefined,
        include: adminAppointmentInclude,
        orderBy: { createdAt: "desc" },
      }),
      this.prisma.appointment.count({ where: status ? { status } : undefined }),
      this.prisma.appointment.count({
        where: { status: AppointmentStatus.REQUESTED },
      }),
    ]);

    return { items, total, requested };
  }

  listAdminAssignees() {
    return this.prisma.user.findMany({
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
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        internalRole: true,
      },
      orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
    });
  }

  async updateForAdmin(
    appointmentId: string,
    dto: {
      status: AppointmentStatus;
      confirmedSlot?: string;
      notes?: string;
      assignedInternalUserId?: string | null;
    },
  ) {
    const appointment = await this.prisma.appointment.findUnique({
      where: { id: appointmentId },
    });
    if (!appointment) throw new NotFoundException("Appointment not found");

    if (dto.assignedInternalUserId) {
      const assignee = await this.prisma.user.findFirst({
        where: {
          id: dto.assignedInternalUserId,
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
        select: { id: true },
      });
      if (!assignee)
        throw new BadRequestException("CRM assignee is not available");
    }

    const confirmedSlot = dto.confirmedSlot
      ? new Date(dto.confirmedSlot)
      : dto.status === AppointmentStatus.CONFIRMED ||
          dto.status === AppointmentStatus.RESCHEDULED
        ? (appointment.confirmedSlot ?? appointment.requestedSlot)
        : undefined;

    return this.prisma.appointment.update({
      where: { id: appointmentId },
      data: {
        status: dto.status,
        ...(confirmedSlot ? { confirmedSlot } : {}),
        ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
        ...(dto.assignedInternalUserId !== undefined
          ? { assignedInternalUserId: dto.assignedInternalUserId }
          : {}),
      },
      include: adminAppointmentInclude,
    });
  }

  async create(
    clientId: string,
    dto: { propertyId: string; requestedSlot: string; notes?: string },
  ) {
    const property = await this.prisma.property.findUnique({
      where: { id: dto.propertyId },
    });
    if (!property) throw new NotFoundException("Property not found");
    const visitableStatuses: PropertyStatus[] = [
      PropertyStatus.APPROVED,
      PropertyStatus.PUBLISHED,
    ];
    if (!visitableStatuses.includes(property.status)) {
      throw new BadRequestException(
        "This property is not available for visits",
      );
    }

    const requestedSlot = new Date(dto.requestedSlot);
    if (requestedSlot <= new Date()) {
      throw new BadRequestException("The requested slot must be in the future");
    }

    const appointment = await this.prisma.appointment.create({
      data: {
        clientId,
        propertyId: dto.propertyId,
        requestedSlot,
        notes: dto.notes,
      },
      include: { property: { include: propertyInclude } },
    });

    const client = await this.prisma.user.findUnique({
      where: { id: clientId },
      select: { firstName: true, lastName: true, email: true, phone: true },
    });
    await this.crm?.createAutomatic({
      agencyId: property.agencyId,
      clientUserId: clientId,
      fullName: client
        ? `${client.firstName} ${client.lastName}`.trim()
        : undefined,
      email: client?.email ?? undefined,
      phone: client?.phone ?? undefined,
      source: "PORTAL_CONTACT",
      propertyId: dto.propertyId,
      message: dto.notes ?? "Demande de visite creee depuis le portail",
    });

    return redactRelatedPropertyPrice(appointment);
  }

  async cancel(clientId: string, appointmentId: string) {
    const appointment = await this.prisma.appointment.findFirst({
      where: { id: appointmentId, clientId },
    });
    if (!appointment) throw new NotFoundException("Appointment not found");
    const cancellableStatuses: AppointmentStatus[] = [
      AppointmentStatus.REQUESTED,
      AppointmentStatus.CONFIRMED,
      AppointmentStatus.RESCHEDULED,
    ];
    if (!cancellableStatuses.includes(appointment.status)) {
      throw new BadRequestException(
        "This appointment can no longer be cancelled",
      );
    }

    const cancelled = await this.prisma.appointment.update({
      where: { id: appointmentId },
      data: { status: AppointmentStatus.CANCELLED },
      include: { property: { include: propertyInclude } },
    });
    return redactRelatedPropertyPrice(cancelled);
  }
}
