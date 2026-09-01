import {
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { randomUUID } from "crypto";
import { PrismaService } from "../../prisma/prisma.service";
import { ConfigService } from "@nestjs/config";
import {
  ImageFile,
  R2StorageService,
} from "../../common/storage/r2-storage.service";
import { CreateDocumentDto } from "./dto/create-document.dto";
import { canManageProperty, propertyAccessInclude } from "./property-access";

@Injectable()
export class DocumentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage?: R2StorageService,
    private readonly config?: ConfigService,
  ) {}

  private async requirePropertyAccess(
    propertyId: string,
    userId: string,
    userRoles: string[] = [],
  ) {
    const property = await this.prisma.property.findUnique({
      where: { id: propertyId },
      include: propertyAccessInclude,
    });
    if (!property) throw new NotFoundException("Property not found");

    const allowedRoles = ["MODERATOR", "ADMIN", "SUPER_ADMIN"];
    if (
      !canManageProperty(property, userId) &&
      !userRoles.some((role) => allowedRoles.includes(role))
    ) {
      throw new ForbiddenException("Access denied to property documents");
    }
    return property;
  }

  async create(
    propertyId: string,
    createDocumentDto: CreateDocumentDto,
    userId: string,
  ) {
    const property = await this.prisma.property.findUnique({
      where: { id: propertyId },
      include: propertyAccessInclude,
    });
    if (!property) {
      throw new NotFoundException("Property not found");
    }

    if (!canManageProperty(property, userId)) {
      throw new ForbiddenException(
        "Only the property owner or assigned agent can add documents",
      );
    }

    return this.prisma.propertyDocument.create({
      data: {
        propertyId,
        type: createDocumentDto.type,
        name: createDocumentDto.name,
        url: createDocumentDto.url,
        isPrivate: true,
      },
    });
  }

  async findAll(propertyId: string, userId: string, userRoles: string[]) {
    await this.requirePropertyAccess(propertyId, userId, userRoles);
    return this.prisma.propertyDocument.findMany({ where: { propertyId } });
  }

  async upload(propertyId: string, file: ImageFile, userId: string) {
    if (!this.storage)
      throw new ServiceUnavailableException(
        "Private R2 document storage is not configured",
      );
    await this.requirePropertyAccess(propertyId, userId);
    const uploaded = await this.storage.uploadDocument(propertyId, file);
    const id = randomUUID();
    const prefix = this.config?.get<string>("API_PREFIX", "api/v1") ?? "api/v1";
    const url = `/${prefix.replace(/^\/+|\/+$/g, "")}/properties/${propertyId}/documents/${id}/download`;
    try {
      return await this.prisma.propertyDocument.create({
        data: {
          id,
          propertyId,
          type: "OTHER",
          name: file.originalname,
          url,
          storageKey: uploaded.key,
          isPrivate: true,
        },
      });
    } catch (error) {
      await this.storage.deleteDocument(uploaded.key).catch(() => undefined);
      throw error;
    }
  }

  async getDownloadUrl(
    propertyId: string,
    documentId: string,
    userId: string,
    userRoles: string[],
  ) {
    await this.requirePropertyAccess(propertyId, userId, userRoles);
    const document = await this.prisma.propertyDocument.findFirst({
      where: { id: documentId, propertyId },
    });
    if (!document) throw new NotFoundException("Document not found");
    if (!document.storageKey) return document.url;
    if (!this.storage)
      throw new ServiceUnavailableException(
        "Private R2 document storage is not configured",
      );
    return this.storage.getDocumentDownloadUrl(document.storageKey);
  }

  async remove(
    propertyId: string,
    documentId: string,
    userId: string,
    userRoles: string[],
  ) {
    await this.requirePropertyAccess(propertyId, userId, userRoles);
    const document = await this.prisma.propertyDocument.findFirst({
      where: { id: documentId, propertyId },
    });
    if (!document) throw new NotFoundException("Document not found");
    await this.prisma.propertyDocument.delete({ where: { id: document.id } });
    if (document.storageKey && this.storage) {
      await this.storage
        .deleteDocument(document.storageKey)
        .catch(() => undefined);
    }
    return { success: true };
  }
}
