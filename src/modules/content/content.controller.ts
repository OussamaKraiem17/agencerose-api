import { BadRequestException, Body, Controller, Delete, Get, Param, Patch, Post, Query, Req, UploadedFile, UseGuards, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import type { MulterOptions } from "@nestjs/platform-express/multer/interfaces/multer-options.interface";
import { ApiBearerAuth, ApiConsumes, ApiTags } from "@nestjs/swagger";
import { ArticleStatus, InternalRole } from "@prisma/client";
import { Roles } from "../../common/decorators/roles.decorator";
import { RolesGuard } from "../../common/guards/roles.guard";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { ContentService } from "./content.service";
import { CreateArticleDto } from "./dto/create-article.dto";
import { UpdateArticleDto } from "./dto/update-article.dto";
import type { ImageFile } from "../../common/storage/r2-storage.service";

const ARTICLE_IMAGE_UPLOAD_OPTIONS: MulterOptions = {
  limits: { fileSize: 8 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, callback) => {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.mimetype)) {
      callback(new BadRequestException("Only JPEG, PNG and WebP images are accepted"), false);
      return;
    }
    callback(null, true);
  },
};

@ApiTags("content")
@Controller("content")
export class ContentController {
  constructor(private readonly content: ContentService) {}

  @Get("articles") list(@Query("category") category?: string) { return this.content.listPublished(category); }
  @Get("articles/:slug") get(@Param("slug") slug: string) { return this.content.getPublished(slug); }

  @Get("admin/articles") @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard) @Roles(InternalRole.ADMIN, InternalRole.SUPER_ADMIN)
  listAdmin(@Query("status") status?: ArticleStatus) { return this.content.listAdmin(status); }

  @Post("admin/articles/cover/upload") @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(InternalRole.ADMIN, InternalRole.SUPER_ADMIN) @ApiConsumes("multipart/form-data")
  @UseInterceptors(FileInterceptor("file", ARTICLE_IMAGE_UPLOAD_OPTIONS))
  uploadCover(@UploadedFile() file: ImageFile) {
    if (!file) throw new BadRequestException("An image file is required");
    return this.content.uploadArticleImage(file);
  }

  @Post("admin/articles") @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard) @Roles(InternalRole.ADMIN, InternalRole.SUPER_ADMIN)
  create(@Req() req: any, @Body() dto: CreateArticleDto, @Query("publish") publish?: string) { return this.content.create(req.user?.userId ?? req.user?.sub, dto, publish === "true"); }

  @Patch("admin/articles/:id") @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard) @Roles(InternalRole.ADMIN, InternalRole.SUPER_ADMIN)
  update(@Param("id") id: string, @Body() dto: UpdateArticleDto, @Query("publish") publish?: string) { return this.content.update(id, dto, publish === undefined ? undefined : publish === "true"); }

  @Delete("admin/articles/:id") @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard) @Roles(InternalRole.ADMIN, InternalRole.SUPER_ADMIN)
  remove(@Param("id") id: string) { return this.content.remove(id); }
}
