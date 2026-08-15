import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateDocumentDto } from './dto/create-document.dto';
import { canManageProperty, propertyAccessInclude } from './property-access';

@Injectable()
export class DocumentsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(propertyId: string, createDocumentDto: CreateDocumentDto, userId: string) {
    const property = await this.prisma.property.findUnique({
      where: { id: propertyId },
      include: propertyAccessInclude,
    });
    if (!property) {
      throw new NotFoundException('Property not found');
    }

    if (!canManageProperty(property, userId)) {
      throw new ForbiddenException('Only the property owner or assigned agent can add documents');
    }

    return this.prisma.propertyDocument.create({
      data: {
        propertyId,
        type: createDocumentDto.type,
        url: createDocumentDto.url,
        isPrivate: true,
      },
    });
  }

  async findAll(propertyId: string, userId: string, userRoles: string[]) {
    const property = await this.prisma.property.findUnique({
      where: { id: propertyId },
      include: propertyAccessInclude,
    });
    if (!property) {
      throw new NotFoundException('Property not found');
    }

    const allowedRoles = ['MODERATOR', 'ADMIN'];
    if (!canManageProperty(property, userId) && !userRoles.some((role) => allowedRoles.includes(role))) {
      throw new ForbiddenException('Access denied to property documents');
    }

    return this.prisma.propertyDocument.findMany({ where: { propertyId } });
  }
}
