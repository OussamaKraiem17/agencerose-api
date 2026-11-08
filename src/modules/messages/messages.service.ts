import {
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { CrmService } from "../crm/crm.service";
import { redactPublicPrice, redactRelatedPropertyPrice } from "../properties/property-pricing";

const userSelect = {
  id: true,
  firstName: true,
  lastName: true,
  email: true,
  isInternal: true,
};
type SelectedUser = {
  id: string;
  firstName: string;
  lastName: string;
  email: string | null;
  isInternal: boolean;
};

const displayUser = (user: SelectedUser) =>
  user.isInternal
    ? { id: user.id, firstName: "Agence", lastName: "Rose", email: null }
    : {
        id: user.id,
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
      };
const propertyInclude = {
  media: {
    where: { type: "PHOTO" },
    orderBy: { order: "asc" as const },
    take: 1,
  },
  agency: { select: { id: true, name: true } },
};

@Injectable()
export class MessagesService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly crm?: CrmService,
  ) {}

  private async assertParticipant(userId: string, conversationId: string) {
    const participant = await this.prisma.conversationParticipant.findUnique({
      where: { conversationId_userId: { conversationId, userId } },
    });
    if (!participant)
      throw new ForbiddenException("Conversation access denied");
  }

  async findConversations(userId: string) {
    const conversations = await this.prisma.conversation.findMany({
      where: { participants: { some: { userId } } },
      include: {
        participants: { include: { user: { select: userSelect } } },
        property: { include: propertyInclude },
        messages: { orderBy: { createdAt: "desc" } },
      },
      orderBy: { createdAt: "desc" },
    });

    return conversations.map((conversation) => ({
      id: conversation.id,
      property: redactPublicPrice(conversation.property),
      participants: conversation.participants
        .filter((item) => item.userId !== userId)
        .map((item) => displayUser(item.user)),
      lastMessage: conversation.messages[0] ?? null,
      unreadCount: conversation.messages.filter(
        (message) => message.senderId !== userId && !message.readAt,
      ).length,
      createdAt: conversation.createdAt,
    }));
  }

  async findConversation(userId: string, conversationId: string) {
    await this.assertParticipant(userId, conversationId);
    await this.markRead(userId, conversationId);

    const conversation = await this.prisma.conversation.findUnique({
      where: { id: conversationId },
      include: {
        participants: { include: { user: { select: userSelect } } },
        property: { include: propertyInclude },
        messages: {
          include: { sender: { select: userSelect } },
          orderBy: { createdAt: "asc" },
        },
      },
    });
    if (!conversation) throw new NotFoundException("Conversation not found");
    return {
      ...redactRelatedPropertyPrice(conversation),
      participants: conversation.participants.map((item) => ({
        ...item,
        user: displayUser(item.user),
      })),
      messages: conversation.messages.map((message) => ({
        ...message,
        sender: displayUser(message.sender),
        isMine: message.senderId === userId,
      })),
    };
  }

  async createConversation(
    userId: string,
    dto: { participantId: string; propertyId?: string; message: string },
  ) {
    if (dto.participantId === userId) {
      throw new ForbiddenException(
        "You cannot start a conversation with yourself",
      );
    }
    const participant = await this.prisma.user.findUnique({
      where: { id: dto.participantId },
    });
    if (!participant) throw new NotFoundException("Participant not found");
    if (dto.propertyId) {
      const property = await this.prisma.property.findUnique({
        where: { id: dto.propertyId },
      });
      if (!property) throw new NotFoundException("Property not found");
    }

    const participantIds = [userId, dto.participantId];
    const existingConversation = await this.prisma.conversation.findFirst({
      where: {
        propertyId: dto.propertyId ?? null,
        AND: [
          { participants: { some: { userId } } },
          { participants: { some: { userId: dto.participantId } } },
          {
            participants: {
              every: { userId: { in: participantIds } },
            },
          },
        ],
      },
      orderBy: { createdAt: "asc" },
    });

    if (existingConversation) {
      const updated = await this.prisma.conversation.update({
        where: { id: existingConversation.id },
        data: {
          messages: { create: { senderId: userId, content: dto.message } },
        },
        include: {
          participants: { include: { user: { select: userSelect } } },
          property: { include: propertyInclude },
          messages: true,
        },
      });
      return redactRelatedPropertyPrice(updated);
    }

    const conversation = await this.prisma.conversation.create({
      data: {
        propertyId: dto.propertyId,
        participants: {
          create: [{ userId }, { userId: dto.participantId }],
        },
        messages: { create: { senderId: userId, content: dto.message } },
      },
      include: {
        participants: { include: { user: { select: userSelect } } },
        property: { include: propertyInclude },
        messages: true,
      },
    });

    if (dto.propertyId) {
      const sender = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { firstName: true, lastName: true, email: true, phone: true },
      });
      await this.crm?.createAutomatic({
        clientUserId: userId,
        fullName: sender
          ? `${sender.firstName} ${sender.lastName}`.trim()
          : undefined,
        email: sender?.email ?? undefined,
        phone: sender?.phone ?? undefined,
        source: "PORTAL_CONTACT",
        propertyId: dto.propertyId,
        message: dto.message,
      });
    }

    return redactRelatedPropertyPrice(conversation);
  }

  async sendMessage(
    userId: string,
    conversationId: string,
    dto: { content: string; attachmentUrl?: string },
  ) {
    await this.assertParticipant(userId, conversationId);
    return this.prisma.message.create({
      data: {
        conversationId,
        senderId: userId,
        content: dto.content,
        attachmentUrl: dto.attachmentUrl,
      },
      include: { sender: { select: userSelect } },
    });
  }

  async deleteConversation(userId: string, conversationId: string) {
    await this.assertParticipant(userId, conversationId);
    await this.prisma.conversation.delete({ where: { id: conversationId } });
    return { deleted: true };
  }

  async markRead(userId: string, conversationId: string) {
    await this.assertParticipant(userId, conversationId);
    const result = await this.prisma.message.updateMany({
      where: { conversationId, senderId: { not: userId }, readAt: null },
      data: { readAt: new Date() },
    });
    return { updated: result.count };
  }
}
