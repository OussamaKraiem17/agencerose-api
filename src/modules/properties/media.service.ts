import {
  Injectable,
  NotFoundException,
  ForbiddenException,
} from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { CreateMediaDto } from "./dto/create-media.dto";
import { UpdateMediaOrderDto } from "./dto/update-media-order.dto";
import { canManageProperty, propertyAccessInclude } from "./property-access";
import {
  ImageFile,
  R2StorageService,
} from "../../common/storage/r2-storage.service";

@Injectable()
export class MediaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: R2StorageService,
  ) {}

  private async requireManageableProperty(propertyId: string, userId: string) {
    const property = await this.prisma.property.findUnique({
      where: { id: propertyId },
      include: propertyAccessInclude,
    });
    if (!property) {
      throw new NotFoundException("Property not found");
    }
    if (!canManageProperty(property, userId)) {
      throw new ForbiddenException(
        "Only the property owner or assigned agent can manage media",
      );
    }
    return property;
  }

  async create(
    propertyId: string,
    createMediaDto: CreateMediaDto,
    userId: string,
  ) {
    await this.requireManageableProperty(propertyId, userId);

    return this.prisma.propertyMedia.create({
      data: {
        propertyId,
        type: createMediaDto.type,
        url: createMediaDto.url ?? "",
      },
    });
  }

  async uploadImages(propertyId: string, files: ImageFile[], userId: string) {
    await this.requireManageableProperty(propertyId, userId);
    const existingCount = await this.prisma.propertyMedia.count({
      where: { propertyId },
    });
    const createdMedia = [];
    const uploadedUrls: string[] = [];

    try {
      for (const [index, file] of files.entries()) {
        const uploaded = await this.storage.uploadImage(propertyId, file);
        uploadedUrls.push(uploaded.url);
        const media = await this.prisma.propertyMedia.create({
          data: {
            propertyId,
            type: file.mimetype.startsWith("video/") ? "VIDEO" : "PHOTO",
            url: uploaded.url,
            order: existingCount + index,
          },
        });
        createdMedia.push(media);
      }
    } catch (error) {
      if (createdMedia.length > 0) {
        await this.prisma.propertyMedia
          .deleteMany({
            where: { id: { in: createdMedia.map((media) => media.id) } },
          })
          .catch(() => undefined);
      }
      await Promise.allSettled(
        uploadedUrls.map((url) => this.storage.deleteImageByUrl(url)),
      );
      throw error;
    }

    return createdMedia;
  }

  async removeByUrl(propertyId: string, url: string, userId: string) {
    await this.requireManageableProperty(propertyId, userId);
    const media = await this.prisma.propertyMedia.findFirst({
      where: { propertyId, url },
    });
    if (!media) return { success: true };

    await this.prisma.propertyMedia.delete({ where: { id: media.id } });
    await this.storage.deleteImageByUrl(media.url).catch(() => undefined);
    return { success: true };
  }

  async remove(propertyId: string, mediaId: string, userId: string) {
    const media = await this.prisma.propertyMedia.findUnique({
      where: { id: mediaId },
    });
    if (!media || media.propertyId !== propertyId) {
      throw new NotFoundException("Media not found");
    }

    const property = await this.prisma.property.findUnique({
      where: { id: propertyId },
      include: propertyAccessInclude,
    });
    if (!property) {
      throw new NotFoundException("Property not found");
    }

    if (!canManageProperty(property, userId)) {
      throw new ForbiddenException(
        "Only the property owner or assigned agent can delete media",
      );
    }

    await this.prisma.propertyMedia.delete({ where: { id: mediaId } });
    await this.storage.deleteImageByUrl(media.url).catch(() => undefined);
    return { success: true };
  }

  async reorder(
    propertyId: string,
    updateMediaOrderDto: UpdateMediaOrderDto,
    userId: string,
  ) {
    const property = await this.prisma.property.findUnique({
      where: { id: propertyId },
      include: { ...propertyAccessInclude, media: true },
    });
    if (!property) {
      throw new NotFoundException("Property not found");
    }

    if (!canManageProperty(property, userId)) {
      throw new ForbiddenException(
        "Only the property owner or assigned agent can reorder media",
      );
    }

    const providedIds = new Set(updateMediaOrderDto.mediaIds);
    const existingIds = property.media.map((item) => item.id);
    if (
      providedIds.size !== updateMediaOrderDto.mediaIds.length ||
      existingIds.some((id) => !providedIds.has(id))
    ) {
      throw new ForbiddenException(
        "Media order list must include all existing media IDs once",
      );
    }

    const updates = updateMediaOrderDto.mediaIds.map((id, index) =>
      this.prisma.propertyMedia.update({
        where: { id },
        data: { order: index },
      }),
    );

    return this.prisma.$transaction(updates);
  }
}
