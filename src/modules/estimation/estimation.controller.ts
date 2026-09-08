import { BadRequestException, Body, Controller, Get, Param, Patch, Post, Query, Req, UploadedFiles, UseGuards, UseInterceptors } from "@nestjs/common";
import { ApiBearerAuth, ApiConsumes, ApiTags } from "@nestjs/swagger";
import { FilesInterceptor } from "@nestjs/platform-express";
import type { MulterOptions } from "@nestjs/platform-express/multer/interfaces/multer-options.interface";
import { EstimationRequestStatus, InternalRole } from "@prisma/client";
import { Throttle } from "@nestjs/throttler";
import { RATE_LIMITS } from "../../config/rate-limit";
import { Roles } from "../../common/decorators/roles.decorator";
import { RolesGuard } from "../../common/guards/roles.guard";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { CreateEstimationRequestDto } from "./dto/create-estimation-request.dto";
import { UpdateEstimationRequestDto } from "./dto/update-estimation-request.dto";
import { EstimationService } from "./estimation.service";

const MAX_ESTIMATION_IMAGES = 5;
const ESTIMATION_IMAGE_UPLOAD_OPTIONS: MulterOptions = {
  limits: { fileSize: 10 * 1024 * 1024, files: MAX_ESTIMATION_IMAGES },
  fileFilter: (_req, file, callback) => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) {
      callback(new BadRequestException('Only JPEG, PNG and WebP images are accepted'), false);
      return;
    }
    callback(null, true);
  },
};

@ApiTags("estimation")
@Controller("estimation-requests")
export class EstimationController {
  constructor(private readonly estimation: EstimationService) {}

  @Post()
  @Throttle({ default: RATE_LIMITS.publicLead })
  @ApiConsumes("multipart/form-data")
  @UseInterceptors(FilesInterceptor("images", MAX_ESTIMATION_IMAGES, ESTIMATION_IMAGE_UPLOAD_OPTIONS))
  create(
    @Body() body: CreateEstimationRequestDto,
    @UploadedFiles() files: Array<{ originalname: string; mimetype: string; buffer: Buffer; size: number }> = [],
  ) {
    let details: Record<string, unknown> | string = body.details;
    if (typeof details === "string") {
      try {
        details = JSON.parse(details) as Record<string, unknown>;
      } catch {
        throw new BadRequestException("details must be valid JSON");
      }
    }
    if (!details || typeof details !== "object" || Array.isArray(details)) {
      throw new BadRequestException("details must be an object");
    }
    return this.estimation.create({ ...body, details }, files);
  }

  @Get("crm")
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(InternalRole.MANAGER, InternalRole.MODERATOR, InternalRole.FINANCE)
  listAssigned(@Req() req: any, @Query("status") status?: EstimationRequestStatus) {
    return this.estimation.listAssigned(req.user?.userId ?? req.user?.sub, status);
  }

  @Patch("crm/:id")
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(InternalRole.MANAGER, InternalRole.MODERATOR, InternalRole.FINANCE)
  updateAssigned(@Req() req: any, @Param("id") id: string, @Body() dto: UpdateEstimationRequestDto) {
    return this.estimation.updateAssigned(req.user?.userId ?? req.user?.sub, id, dto);
  }

  @Get("admin")
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(InternalRole.ADMIN, InternalRole.SUPER_ADMIN)
  list(@Query("status") status?: EstimationRequestStatus) {
    return this.estimation.list(status);
  }

  @Get("admin/assignees")
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(InternalRole.ADMIN, InternalRole.SUPER_ADMIN)
  assignees() {
    return this.estimation.assignees();
  }

  @Patch("admin/:id")
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(InternalRole.ADMIN, InternalRole.SUPER_ADMIN)
  update(@Param("id") id: string, @Body() dto: UpdateEstimationRequestDto) {
    return this.estimation.update(id, dto);
  }

  @Post("admin/:id/message")
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(InternalRole.ADMIN, InternalRole.SUPER_ADMIN)
  sendMessage(@Req() req: any, @Param("id") id: string, @Body("content") content: string) {
    return this.estimation.sendMessage(req.user?.userId ?? req.user?.sub, id, content);
  }
}
