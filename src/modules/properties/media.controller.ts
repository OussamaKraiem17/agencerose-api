import { BadRequestException, Controller, Post, Delete, Patch, Param, Body, UseGuards, Request, UploadedFiles, UseInterceptors } from '@nestjs/common';
import { ApiBearerAuth, ApiTags, ApiOperation, ApiResponse, ApiConsumes } from '@nestjs/swagger';
import { FilesInterceptor } from '@nestjs/platform-express';
import type { MulterOptions } from '@nestjs/platform-express/multer/interfaces/multer-options.interface';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { MediaService } from './media.service';
import { CreateMediaDto } from './dto/create-media.dto';
import { UpdateMediaOrderDto } from './dto/update-media-order.dto';

export const MAX_PROPERTY_MEDIA_FILES = 10;

export const PROPERTY_MEDIA_UPLOAD_OPTIONS: MulterOptions = {
  limits: {
    fileSize: 50 * 1024 * 1024,
    files: MAX_PROPERTY_MEDIA_FILES,
  },
  fileFilter: (_req, file, callback) => {
    if (
      ![
        'image/jpeg',
        'image/png',
        'image/webp',
        'video/mp4',
        'video/webm',
        'video/quicktime',
      ].includes(file.mimetype)
    ) {
      callback(new BadRequestException('Only JPEG, PNG, WebP, MP4, WebM and MOV media are accepted'), false);
      return;
    }
    callback(null, true);
  },
};

@ApiTags('properties')
@Controller('properties/:propertyId/media')
export class MediaController {
  constructor(private readonly mediaService: MediaService) {}

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Post('upload')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FilesInterceptor('files', MAX_PROPERTY_MEDIA_FILES, PROPERTY_MEDIA_UPLOAD_OPTIONS))
  @ApiOperation({ summary: 'Upload property images to Cloudflare R2' })
  async upload(
    @Param('propertyId') propertyId: string,
    @UploadedFiles() files: Array<{ originalname: string; mimetype: string; buffer: Buffer; size: number }>,
    @Request() req: any,
  ) {
    if (!files?.length) throw new BadRequestException('At least one image is required');
    const userId = req.user?.userId ?? req.user?.sub;
    return this.mediaService.uploadImages(propertyId, files, userId);
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Delete()
  @ApiOperation({ summary: 'Delete property media by URL' })
  async removeByUrl(@Param('propertyId') propertyId: string, @Body('url') url: string, @Request() req: any) {
    const userId = req.user?.userId ?? req.user?.sub;
    return this.mediaService.removeByUrl(propertyId, url, userId);
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Post()
  @ApiOperation({ summary: 'Add media to a property' })
  @ApiResponse({ status: 201, description: 'Media created' })
  async create(@Param('propertyId') propertyId: string, @Body() createMediaDto: CreateMediaDto, @Request() req: any) {
    const userId = req.user?.userId ?? req.user?.sub;
    return this.mediaService.create(propertyId, createMediaDto, userId);
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Delete(':mediaId')
  @ApiOperation({ summary: 'Delete media from a property' })
  @ApiResponse({ status: 200, description: 'Media deleted' })
  async remove(@Param('propertyId') propertyId: string, @Param('mediaId') mediaId: string, @Request() req: any) {
    const userId = req.user?.userId ?? req.user?.sub;
    return this.mediaService.remove(propertyId, mediaId, userId);
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Patch('order')
  @ApiOperation({ summary: 'Update property media order' })
  @ApiResponse({ status: 200, description: 'Media order updated' })
  async reorder(@Param('propertyId') propertyId: string, @Body() updateMediaOrderDto: UpdateMediaOrderDto, @Request() req: any) {
    const userId = req.user?.userId ?? req.user?.sub;
    return this.mediaService.reorder(propertyId, updateMediaOrderDto, userId);
  }
}
