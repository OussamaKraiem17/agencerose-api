import { BadRequestException, Controller, Post, Get, Delete, Param, Body, UseGuards, Request, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { MulterOptions } from '@nestjs/platform-express/multer/interfaces/multer-options.interface';
import { ApiBearerAuth, ApiTags, ApiOperation, ApiResponse, ApiConsumes } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { DocumentsService } from './documents.service';
import { CreateDocumentDto } from './dto/create-document.dto';
import type { ImageFile } from '../../common/storage/r2-storage.service';

const DOCUMENT_UPLOAD_OPTIONS: MulterOptions = {
  limits: { fileSize: 20 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, callback) => {
    const accepted = [
      'application/pdf',
      'image/jpeg',
      'image/png',
      'image/webp',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ];
    if (!accepted.includes(file.mimetype)) {
      callback(new BadRequestException('Only PDF, JPEG, PNG, WebP and DOCX documents are accepted'), false);
      return;
    }
    callback(null, true);
  },
};

@ApiTags('properties')
@Controller('properties/:propertyId/documents')
export class DocumentsController {
  constructor(private readonly documentsService: DocumentsService) {}

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Post()
  @ApiOperation({ summary: 'Add a document to a property' })
  @ApiResponse({ status: 201, description: 'Document created' })
  async create(@Param('propertyId') propertyId: string, @Body() createDocumentDto: CreateDocumentDto, @Request() req: any) {
    const userId = req.user?.userId ?? req.user?.sub;
    return this.documentsService.create(propertyId, createDocumentDto, userId);
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Post('upload')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file', DOCUMENT_UPLOAD_OPTIONS))
  @ApiOperation({ summary: 'Upload a private property document to Cloudflare R2' })
  async upload(@Param('propertyId') propertyId: string, @UploadedFile() file: ImageFile, @Request() req: any) {
    if (!file) throw new BadRequestException('A document file is required');
    const userId = req.user?.userId ?? req.user?.sub;
    return this.documentsService.upload(propertyId, file, userId);
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Get()
  @ApiOperation({ summary: 'List documents for a property' })
  @ApiResponse({ status: 200, description: 'Documents retrieved' })
  async findAll(@Param('propertyId') propertyId: string, @Request() req: any) {
    const userId = req.user?.userId ?? req.user?.sub;
    const roles = [
      ...(Array.isArray(req.user?.roles) ? req.user.roles : []),
      req.user?.internalRole,
    ].filter((role): role is string => typeof role === 'string');
    return this.documentsService.findAll(propertyId, userId, roles);
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Get(':documentId/download')
  @ApiOperation({ summary: 'Download a private property document' })
  async download(@Param('propertyId') propertyId: string, @Param('documentId') documentId: string, @Request() req: any) {
    const userId = req.user?.userId ?? req.user?.sub;
    const roles = [
      ...(Array.isArray(req.user?.roles) ? req.user.roles : []),
      req.user?.internalRole,
    ].filter((role): role is string => typeof role === 'string');
    const url = await this.documentsService.getDownloadUrl(propertyId, documentId, userId, roles);
    return { url };
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Delete(':documentId')
  @ApiOperation({ summary: 'Delete a property document' })
  async remove(@Param('propertyId') propertyId: string, @Param('documentId') documentId: string, @Request() req: any) {
    const userId = req.user?.userId ?? req.user?.sub;
    const roles = [
      ...(Array.isArray(req.user?.roles) ? req.user.roles : []),
      req.user?.internalRole,
    ].filter((role): role is string => typeof role === 'string');
    return this.documentsService.remove(propertyId, documentId, userId, roles);
  }
}
