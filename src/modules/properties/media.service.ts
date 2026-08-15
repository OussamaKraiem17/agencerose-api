import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateMediaDto } from './dto/create-media.dto';
import { UpdateMediaOrderDto } from './dto/update-media-order.dto';
import { canManageProperty, propertyAccessInclude } from './property-access';
import { GoogleDriveStorageService, PropertyImageFile } from './google-drive-storage.service';

@Injectable()
export class MediaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly googleDriveStorage: GoogleDriveStorageService,
  ) {}

  private async requireManageableProperty(propertyId: string, userId: string) {
    const property = await this.prisma.property.findUnique({
      where: { id: propertyId },
      include: propertyAccessInclude,
    });
    if (!property) {
      throw new NotFoundException('Property not found');
    }
    if (!canManageProperty(property, userId)) {
      throw new ForbiddenException('Only the property owner or assigned agent can manage media');
    }
    return property;
  }

  async create(propertyId: string, createMediaDto: CreateMediaDto, userId: string) {
    await this.requireManageableProperty(propertyId, userId);

    return this.prisma.propertyMedia.create({
      data: {
        propertyId,
        type: createMediaDto.type,
        url: createMediaDto.url ?? '',
      },
    });
  }

  async uploadImages(propertyId: string, files: PropertyImageFile[], userId: string) {
    await this.requireManageableProperty(propertyId, userId);
    const existingCount = await this.prisma.propertyMedia.count({ where: { propertyId } });
    const createdMedia = [];

    for (const [index, file] of files.entries()) {
      const uploaded = await this.googleDriveStorage.uploadImage(propertyId, file);
      try {
        const media = await this.prisma.propertyMedia.create({
          data: {
            propertyId,
            type: 'PHOTO',
            url: uploaded.url,
            order: existingCount + index,
          },
        });
        createdMedia.push(media);
      } catch (error) {
        await this.googleDriveStorage.deleteImageByUrl(uploaded.url).catch(() => undefined);
        throw error;
      }
    }

    return createdMedia;
  }

  async removeByUrl(propertyId: string, url: string, userId: string) {
    await this.requireManageableProperty(propertyId, userId);
    const media = await this.prisma.propertyMedia.findFirst({ where: { propertyId, url } });
    if (!media) return { success: true };

    await this.prisma.propertyMedia.delete({ where: { id: media.id } });
    await this.googleDriveStorage.deleteImageByUrl(media.url).catch(() => undefined);
    return { success: true };
  }

  async remove(propertyId: string, mediaId: string, userId: string) {
    const media = await this.prisma.propertyMedia.findUnique({ where: { id: mediaId } });
    if (!media || media.propertyId !== propertyId) {
      throw new NotFoundException('Media not found');
    }

    const property = await this.prisma.property.findUnique({
      where: { id: propertyId },
      include: propertyAccessInclude,
    });
    if (!property) {
      throw new NotFoundException('Property not found');
    }

    if (!canManageProperty(property, userId)) {
      throw new ForbiddenException('Only the property owner or assigned agent can delete media');
    }

    await this.prisma.propertyMedia.delete({ where: { id: mediaId } });
    await this.googleDriveStorage.deleteImageByUrl(media.url).catch(() => undefined);
    return { success: true };
  }

  async reorder(propertyId: string, updateMediaOrderDto: UpdateMediaOrderDto, userId: string) {
    const property = await this.prisma.property.findUnique({
      where: { id: propertyId },
      include: { ...propertyAccessInclude, media: true },
    });
    if (!property) {
      throw new NotFoundException('Property not found');
    }

    if (!canManageProperty(property, userId)) {
      throw new ForbiddenException('Only the property owner or assigned agent can reorder media');
    }

    const providedIds = new Set(updateMediaOrderDto.mediaIds);
    const existingIds = property.media.map((item) => item.id);
    if (providedIds.size !== updateMediaOrderDto.mediaIds.length || existingIds.some((id) => !providedIds.has(id))) {
      throw new ForbiddenException('Media order list must include all existing media IDs once');
    }

    const updates = updateMediaOrderDto.mediaIds.map((id, index) =>
      this.prisma.propertyMedia.update({ where: { id }, data: { order: index } }),
    );

    return this.prisma.$transaction(updates);
  }
}
