import { ForbiddenException, NotFoundException } from "@nestjs/common";
import { DocumentsService } from "../src/modules/properties/documents.service";

describe("DocumentsService", () => {
  let service: DocumentsService;
  let prisma: any;

  const accessRelations = (ownerUserId?: string, agentUserId?: string) => ({
    owner: ownerUserId ? { userId: ownerUserId } : null,
    agent: agentUserId ? { userId: agentUserId } : null,
    agency: null,
  });

  beforeEach(() => {
    prisma = {
      property: {
        findUnique: jest.fn(),
      },
      propertyDocument: {
        create: jest.fn(),
        findMany: jest.fn(),
      },
    };
    service = new DocumentsService(prisma);
  });

  it("creates a private document for the property owner", async () => {
    prisma.property.findUnique.mockResolvedValueOnce({
      id: "prop-1",
      ownerId: "owner-profile-1",
      agentId: "agent-profile-1",
      ...accessRelations("owner-user-1", "agent-user-1"),
    });
    prisma.propertyDocument.create.mockResolvedValueOnce({
      id: "doc-1",
      type: "TITLE",
      url: "https://example.com/title.pdf",
      isPrivate: true,
    });

    const document = await service.create(
      "prop-1",
      {
        type: "TITLE",
        name: "titre.pdf",
        url: "https://example.com/title.pdf",
      },
      "owner-user-1",
    );

    expect(prisma.propertyDocument.create).toHaveBeenCalledWith({
      data: {
        propertyId: "prop-1",
        type: "TITLE",
        name: "titre.pdf",
        url: "https://example.com/title.pdf",
        isPrivate: true,
      },
    });
    expect(document).toEqual({
      id: "doc-1",
      type: "TITLE",
      url: "https://example.com/title.pdf",
      isPrivate: true,
    });
  });

  it("throws ForbiddenException when listing documents as an unauthorized user", async () => {
    prisma.property.findUnique.mockResolvedValueOnce({
      id: "prop-1",
      ...accessRelations("owner-user-1", "agent-user-1"),
    });

    await expect(service.findAll("prop-1", "other-user", [])).rejects.toThrow(
      ForbiddenException,
    );
  });

  it("returns documents when the user is a moderator", async () => {
    prisma.property.findUnique.mockResolvedValueOnce({
      id: "prop-1",
      ...accessRelations("owner-user-1", "agent-user-1"),
    });
    prisma.propertyDocument.findMany.mockResolvedValueOnce([
      {
        id: "doc-1",
        propertyId: "prop-1",
        type: "TITLE",
        url: "https://example.com/title.pdf",
        isPrivate: true,
      },
    ]);

    const documents = await service.findAll("prop-1", "moderator-1", [
      "MODERATOR",
    ]);

    expect(prisma.propertyDocument.findMany).toHaveBeenCalledWith({
      where: { propertyId: "prop-1" },
    });
    expect(documents).toEqual([
      {
        id: "doc-1",
        propertyId: "prop-1",
        type: "TITLE",
        url: "https://example.com/title.pdf",
        isPrivate: true,
      },
    ]);
  });

  it("returns documents when the user is a super admin", async () => {
    prisma.property.findUnique.mockResolvedValueOnce({
      id: "prop-1",
      ...accessRelations("owner-user-1", "agent-user-1"),
    });
    prisma.propertyDocument.findMany.mockResolvedValueOnce([
      { id: "doc-1", propertyId: "prop-1" },
    ]);

    const documents = await service.findAll("prop-1", "super-admin-1", [
      "SUPER_ADMIN",
    ]);

    expect(documents).toEqual([{ id: "doc-1", propertyId: "prop-1" }]);
  });
});
