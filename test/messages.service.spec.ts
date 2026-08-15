import { ForbiddenException } from "@nestjs/common";
import { MessagesService } from "../src/modules/messages/messages.service";

describe("MessagesService", () => {
  let service: MessagesService;
  let prisma: any;

  beforeEach(() => {
    prisma = {
      conversation: {
        findMany: jest.fn(),
        findFirst: jest.fn(),
        create: jest.fn(),
        delete: jest.fn(),
        update: jest.fn(),
      },
      conversationParticipant: { findUnique: jest.fn() },
      message: { create: jest.fn() },
      property: { findUnique: jest.fn() },
      user: { findUnique: jest.fn() },
    };
    service = new MessagesService(prisma);
  });

  it("scopes conversation listing to the authenticated participant", async () => {
    prisma.conversation.findMany.mockResolvedValue([]);
    await service.findConversations("user-1");
    expect(prisma.conversation.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { participants: { some: { userId: "user-1" } } },
      }),
    );
  });

  it("shows internal CRM participants as Agence Rose", async () => {
    prisma.conversation.findMany.mockResolvedValue([
      {
        id: "conversation-1",
        participants: [
          {
            userId: "client-1",
            user: {
              id: "client-1",
              firstName: "Client",
              lastName: "Test",
              email: "client@example.com",
              isInternal: false,
            },
          },
          {
            userId: "staff-1",
            user: {
              id: "staff-1",
              firstName: "Jean",
              lastName: "Dupont",
              email: "jean@agencerose.cd",
              isInternal: true,
            },
          },
        ],
        property: null,
        messages: [],
        createdAt: new Date(),
      },
    ]);

    const conversations = await service.findConversations("client-1");

    expect(conversations[0].participants).toEqual([
      { id: "staff-1", firstName: "Agence", lastName: "Rose", email: null },
    ]);
  });

  it("rejects sending into a conversation the user does not belong to", async () => {
    prisma.conversationParticipant.findUnique.mockResolvedValue(null);
    await expect(
      service.sendMessage("user-1", "conversation-1", { content: "Bonjour" }),
    ).rejects.toThrow(ForbiddenException);
    expect(prisma.message.create).not.toHaveBeenCalled();
  });

  it("creates a message for a valid participant", async () => {
    prisma.conversationParticipant.findUnique.mockResolvedValue({
      id: "participant-1",
    });
    prisma.message.create.mockResolvedValue({ id: "message-1" });
    await service.sendMessage("user-1", "conversation-1", {
      content: "Bonjour",
    });
    expect(prisma.message.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          conversationId: "conversation-1",
          senderId: "user-1",
          content: "Bonjour",
        }),
      }),
    );
  });

  it("deletes a conversation when the user is a participant", async () => {
    prisma.conversationParticipant.findUnique.mockResolvedValue({
      id: "participant-1",
    });
    prisma.conversation.delete.mockResolvedValue({ id: "conversation-1" });

    await expect(
      service.deleteConversation("user-1", "conversation-1"),
    ).resolves.toEqual({ deleted: true });
    expect(prisma.conversation.delete).toHaveBeenCalledWith({
      where: { id: "conversation-1" },
    });
  });

  it("rejects deleting a conversation the user does not belong to", async () => {
    prisma.conversationParticipant.findUnique.mockResolvedValue(null);

    await expect(
      service.deleteConversation("user-1", "conversation-1"),
    ).rejects.toThrow(ForbiddenException);
    expect(prisma.conversation.delete).not.toHaveBeenCalled();
  });

  it("reuses the existing conversation for the same participants and property", async () => {
    prisma.user.findUnique.mockResolvedValue({ id: "user-2" });
    prisma.property.findUnique.mockResolvedValue({ id: "property-1" });
    prisma.conversation.findFirst.mockResolvedValue({ id: "conversation-1" });
    prisma.conversation.update.mockResolvedValue({ id: "conversation-1" });

    await service.createConversation("user-1", {
      participantId: "user-2",
      propertyId: "property-1",
      message: "Is this still available?",
    });

    expect(prisma.conversation.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ propertyId: "property-1" }),
      }),
    );
    expect(prisma.conversation.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "conversation-1" },
        data: {
          messages: {
            create: {
              senderId: "user-1",
              content: "Is this still available?",
            },
          },
        },
      }),
    );
    expect(prisma.conversation.create).not.toHaveBeenCalled();
  });

  it("creates a conversation when the participants have no chat for that property", async () => {
    prisma.user.findUnique.mockResolvedValue({ id: "user-2" });
    prisma.property.findUnique.mockResolvedValue({ id: "property-1" });
    prisma.conversation.findFirst.mockResolvedValue(null);
    prisma.conversation.create.mockResolvedValue({ id: "conversation-2" });

    await service.createConversation("user-1", {
      participantId: "user-2",
      propertyId: "property-1",
      message: "Hello",
    });

    expect(prisma.conversation.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          propertyId: "property-1",
          messages: { create: { senderId: "user-1", content: "Hello" } },
        }),
      }),
    );
  });
});
