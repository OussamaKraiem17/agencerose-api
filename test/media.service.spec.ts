import { ForbiddenException, NotFoundException } from "@nestjs/common";

jest.mock("../src/modules/properties/google-drive-storage.service", () => ({
  GoogleDriveStorageService: class GoogleDriveStorageService {},
}));

import { MediaService } from "../src/modules/properties/media.service";

describe("MediaService", () => {
  let service: MediaService;
  let prisma: any;
  let googleDriveStorage: any;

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
      propertyMedia: {
        create: jest.fn(),
        count: jest.fn(),
        findFirst: jest.fn(),
        findUnique: jest.fn(),
        delete: jest.fn(),
        deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
        update: jest.fn(),
      },
      $transaction: jest.fn(),
    };
    googleDriveStorage = {
      uploadImage: jest.fn(),
      deleteImageByUrl: jest.fn().mockResolvedValue(undefined),
    };
    service = new MediaService(prisma, googleDriveStorage);
  });

  it("uploads a fake image to Drive and stores the returned media URL", async () => {
    const fakeImage = {
      originalname: "fake-property.jpg",
      mimetype: "image/jpeg",
      buffer: Buffer.from("fake-jpeg-image-data"),
      size: 20,
    };
    const driveUrl =
      "https://drive.google.com/uc?export=view&id=fake-drive-file-id";

    prisma.property.findUnique.mockResolvedValueOnce({
      id: "prop-1",
      ...accessRelations("owner-user-1"),
    });
    prisma.propertyMedia.count.mockResolvedValueOnce(2);
    googleDriveStorage.uploadImage.mockResolvedValueOnce({
      fileId: "fake-drive-file-id",
      url: driveUrl,
    });
    prisma.propertyMedia.create.mockResolvedValueOnce({
      id: "media-3",
      propertyId: "prop-1",
      type: "PHOTO",
      url: driveUrl,
      order: 2,
    });

    const result = await service.uploadImages(
      "prop-1",
      [fakeImage],
      "owner-user-1",
    );

    expect(googleDriveStorage.uploadImage).toHaveBeenCalledWith(
      "prop-1",
      fakeImage,
    );
    expect(prisma.propertyMedia.create).toHaveBeenCalledWith({
      data: {
        propertyId: "prop-1",
        type: "PHOTO",
        url: driveUrl,
        order: 2,
      },
    });
    expect(result).toEqual([
      expect.objectContaining({ id: "media-3", url: driveUrl, order: 2 }),
    ]);
  });

  it("removes the fake Drive file if storing its media record fails", async () => {
    const fakeImage = {
      originalname: "failed.jpg",
      mimetype: "image/jpeg",
      buffer: Buffer.from("fake-image"),
      size: 10,
    };
    const driveUrl =
      "https://drive.google.com/uc?export=view&id=orphan-file-id";

    prisma.property.findUnique.mockResolvedValueOnce({
      id: "prop-1",
      ...accessRelations("owner-user-1"),
    });
    prisma.propertyMedia.count.mockResolvedValueOnce(0);
    googleDriveStorage.uploadImage.mockResolvedValueOnce({
      fileId: "orphan-file-id",
      url: driveUrl,
    });
    prisma.propertyMedia.create.mockRejectedValueOnce(
      new Error("Database unavailable"),
    );

    await expect(
      service.uploadImages("prop-1", [fakeImage], "owner-user-1"),
    ).rejects.toThrow("Database unavailable");
    expect(googleDriveStorage.deleteImageByUrl).toHaveBeenCalledWith(driveUrl);
  });

  it("cleans up earlier photos when a later upload in the batch fails", async () => {
    const firstImage = {
      originalname: "first.jpg",
      mimetype: "image/jpeg",
      buffer: Buffer.from("first"),
      size: 5,
    };
    const secondImage = { ...firstImage, originalname: "second.jpg" };
    const firstUrl = "https://cdn.example.com/first.jpg";

    prisma.property.findUnique.mockResolvedValueOnce({
      id: "prop-1",
      ...accessRelations("owner-user-1"),
    });
    prisma.propertyMedia.count.mockResolvedValueOnce(0);
    googleDriveStorage.uploadImage
      .mockResolvedValueOnce({ url: firstUrl })
      .mockRejectedValueOnce(new Error("R2 unavailable"));
    prisma.propertyMedia.create.mockResolvedValueOnce({
      id: "media-1",
      propertyId: "prop-1",
      type: "PHOTO",
      url: firstUrl,
      order: 0,
    });

    await expect(
      service.uploadImages("prop-1", [firstImage, secondImage], "owner-user-1"),
    ).rejects.toThrow("R2 unavailable");

    expect(prisma.propertyMedia.deleteMany).toHaveBeenCalledWith({
      where: { id: { in: ["media-1"] } },
    });
    expect(googleDriveStorage.deleteImageByUrl).toHaveBeenCalledWith(firstUrl);
  });

  it("creates media when the user is the assigned agent", async () => {
    prisma.property.findUnique.mockResolvedValueOnce({
      id: "prop-1",
      agentId: "agent-profile-1",
      ownerId: "owner-profile-1",
      ...accessRelations("owner-user-1", "agent-user-1"),
    });
    prisma.propertyMedia.create.mockResolvedValueOnce({
      id: "media-1",
      type: "PHOTO",
      url: "https://example.com/photo.jpg",
    });

    const media = await service.create(
      "prop-1",
      { type: "PHOTO", url: "https://example.com/photo.jpg" },
      "agent-user-1",
    );

    expect(prisma.propertyMedia.create).toHaveBeenCalledWith({
      data: {
        propertyId: "prop-1",
        type: "PHOTO",
        url: "https://example.com/photo.jpg",
      },
    });
    expect(media).toEqual({
      id: "media-1",
      type: "PHOTO",
      url: "https://example.com/photo.jpg",
    });
  });

  it("throws NotFoundException when creating media for a missing property", async () => {
    prisma.property.findUnique.mockResolvedValueOnce(null);
    await expect(
      service.create(
        "prop-1",
        { type: "VIDEO", url: "https://example.com/video.mp4" },
        "agent-1",
      ),
    ).rejects.toThrow(NotFoundException);
  });

  it("throws ForbiddenException when deleting media as an unauthorized user", async () => {
    prisma.propertyMedia.findUnique.mockResolvedValueOnce({
      id: "media-1",
      propertyId: "prop-1",
    });
    prisma.property.findUnique.mockResolvedValueOnce({
      id: "prop-1",
      ...accessRelations("owner-user-1", "agent-user-1"),
    });

    await expect(
      service.remove("prop-1", "media-1", "other-user"),
    ).rejects.toThrow(ForbiddenException);
  });

  it("reorders media with a valid list of all existing IDs", async () => {
    prisma.property.findUnique.mockResolvedValueOnce({
      id: "prop-1",
      media: [{ id: "media-1" }, { id: "media-2" }],
      ...accessRelations("owner-user-1", "agent-user-1"),
    });
    prisma.$transaction.mockResolvedValueOnce([
      { id: "media-1", order: 0 },
      { id: "media-2", order: 1 },
    ]);

    const result = await service.reorder(
      "prop-1",
      { mediaIds: ["media-1", "media-2"] },
      "agent-user-1",
    );

    expect(prisma.$transaction).toHaveBeenCalled();
    expect(result).toEqual([
      { id: "media-1", order: 0 },
      { id: "media-2", order: 1 },
    ]);
  });
});
