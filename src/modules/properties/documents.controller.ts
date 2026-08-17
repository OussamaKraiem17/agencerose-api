import { Controller, Post, Get, Param, Body, UseGuards, Request } from '@nestjs/common';
import { ApiBearerAuth, ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { DocumentsService } from './documents.service';
import { CreateDocumentDto } from './dto/create-document.dto';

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
}
