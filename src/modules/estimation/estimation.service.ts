import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { EstimationRequestStatus, Prisma, UserStatus } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { MessagesService } from "../messages/messages.service";
import { ImageFile, R2StorageService } from "../../common/storage/r2-storage.service";
import { CreateEstimationRequestDto } from "./dto/create-estimation-request.dto";
import { UpdateEstimationRequestDto } from "./dto/update-estimation-request.dto";

const userSelect = {
  id: true,
  firstName: true,
  lastName: true,
  email: true,
  phone: true,
  internalRole: true,
} as const;

@Injectable()
export class EstimationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly messages: MessagesService,
    private readonly storage: R2StorageService,
  ) {}

  async create(dto: CreateEstimationRequestDto, files: ImageFile[] = []) {
    if (files.length > 5) throw new BadRequestException("You can upload a maximum of 5 images");
    const email = dto.email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({ where: { email }, select: { id: true } });
    const request = await this.prisma.estimationRequest.create({
      data: {
        fullName: dto.fullName.trim(),
        email,
        phone: dto.phone.trim(),
        details: dto.details as Prisma.InputJsonValue,
        images: [],
        userId: user?.id,
      },
      include: { assignedTo: { select: userSelect } },
    });

    const uploaded: Array<{ key: string; url: string; originalName: string; size: number; mimeType: string }> = [];
    try {
      for (const file of files) {
        const result = await this.storage.uploadEstimationImage(request.id, file);
        uploaded.push({ key: result.key, url: result.url, originalName: file.originalname, size: file.size, mimeType: file.mimetype });
      }
      return this.prisma.estimationRequest.update({
        where: { id: request.id },
        data: { images: uploaded as unknown as Prisma.InputJsonValue },
        include: { assignedTo: { select: userSelect } },
      });
    } catch (error) {
      await Promise.allSettled(uploaded.map((image) => this.storage.deleteImageByUrl(image.url)));
      await this.prisma.estimationRequest.delete({ where: { id: request.id } }).catch(() => undefined);
      throw error;
    }
  }

  async list(status?: EstimationRequestStatus) {
    const where = status ? { status } : {};
    const [items, total, pending] = await Promise.all([
      this.prisma.estimationRequest.findMany({
        where,
        orderBy: { createdAt: "desc" },
        include: { user: { select: userSelect }, assignedTo: { select: userSelect } },
      }),
      this.prisma.estimationRequest.count({ where }),
      this.prisma.estimationRequest.count({ where: { status: EstimationRequestStatus.NEW } }),
    ]);
    return { items, total, pending };
  }

  async listAssigned(userId: string, status?: EstimationRequestStatus) {
    const where = { assignedToId: userId, ...(status ? { status } : {}) };
    const [items, total] = await Promise.all([
      this.prisma.estimationRequest.findMany({
        where,
        orderBy: { createdAt: "desc" },
        include: { user: { select: userSelect }, assignedTo: { select: userSelect } },
      }),
      this.prisma.estimationRequest.count({ where }),
    ]);
    return { items, total };
  }

  async assignees() {
    return this.prisma.user.findMany({
      where: { isInternal: true, status: UserStatus.ACTIVE, internalRole: { not: null } },
      orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
      select: userSelect,
    });
  }

  async update(id: string, dto: UpdateEstimationRequestDto) {
    const request = await this.prisma.estimationRequest.findUnique({ where: { id } });
    if (!request) throw new NotFoundException("Estimation request not found");
    if (dto.assignedToId) {
      const assignee = await this.prisma.user.findFirst({
        where: { id: dto.assignedToId, isInternal: true, status: UserStatus.ACTIVE },
        select: { id: true },
      });
      if (!assignee) throw new BadRequestException("Assigned user must be an active CRM member");
    }
    return this.prisma.estimationRequest.update({
      where: { id },
      data: {
        status: dto.status,
        assignedToId: dto.assignedToId,
        adminNotes: dto.adminNotes,
      },
      include: { user: { select: userSelect }, assignedTo: { select: userSelect } },
    });
  }

  async updateAssigned(userId: string, id: string, dto: UpdateEstimationRequestDto) {
    const request = await this.prisma.estimationRequest.findFirst({ where: { id, assignedToId: userId } });
    if (!request) throw new NotFoundException("Assigned estimation request not found");
    return this.prisma.estimationRequest.update({
      where: { id },
      data: { status: dto.status, adminNotes: dto.adminNotes },
      include: { user: { select: userSelect }, assignedTo: { select: userSelect } },
    });
  }

  async sendMessage(actorId: string, id: string, content: string) {
    const request = await this.prisma.estimationRequest.findUnique({ where: { id } });
    if (!request) throw new NotFoundException("Estimation request not found");
    const recipient = request.userId
      ? await this.prisma.user.findUnique({ where: { id: request.userId }, select: { id: true } })
      : await this.prisma.user.findUnique({ where: { email: request.email }, select: { id: true } });
    if (!recipient) {
      throw new BadRequestException("This request is not linked to a platform account; use email or phone instead");
    }
    const conversation = await this.messages.createConversation(actorId, {
      participantId: recipient.id,
      message: content.trim(),
    });
    await this.prisma.estimationRequest.update({
      where: { id },
      data: { status: EstimationRequestStatus.CONTACTED },
    });
    return conversation;
  }
}
