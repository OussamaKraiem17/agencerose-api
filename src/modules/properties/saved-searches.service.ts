import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateSavedSearchDto } from './dto/create-saved-search.dto';
import { UpdateSavedSearchDto } from './dto/update-saved-search.dto';

@Injectable()
export class SavedSearchesService {
  constructor(private readonly prisma: PrismaService) {}

  async create(userId: string, dto: CreateSavedSearchDto) {
    return this.prisma.savedSearch.create({
      data: {
        userId,
        criteria: dto.criteria as Prisma.InputJsonValue,
        frequency: dto.frequency,
        isActive: dto.isActive ?? true,
      },
    });
  }

  async findByUser(userId: string) {
    return this.prisma.savedSearch.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
  }

  private async findExisting(id: string) {
    const savedSearch = await this.prisma.savedSearch.findUnique({ where: { id } });
    if (!savedSearch) {
      throw new NotFoundException('Saved search not found');
    }
    return savedSearch;
  }

  private assertOwner(userId: string, ownerId: string) {
    if (ownerId !== userId) {
      throw new ForbiddenException('You are not allowed to modify this saved search');
    }
  }

  async update(id: string, userId: string, dto: UpdateSavedSearchDto) {
    const savedSearch = await this.findExisting(id);
    this.assertOwner(userId, savedSearch.userId);

    const data: any = {};
    if (dto.frequency !== undefined) data.frequency = dto.frequency;
    if (dto.isActive !== undefined) data.isActive = dto.isActive;

    return this.prisma.savedSearch.update({
      where: { id },
      data,
    });
  }

  async remove(id: string, userId: string) {
    const savedSearch = await this.findExisting(id);
    this.assertOwner(userId, savedSearch.userId);

    await this.prisma.savedSearch.delete({ where: { id } });
    return { deleted: true };
  }
}
