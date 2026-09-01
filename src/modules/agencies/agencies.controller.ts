import {
  Body,
  BadRequestException,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Delete,
  Req,
  Query,
  UseGuards,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import type { MulterOptions } from "@nestjs/platform-express/multer/interfaces/multer-options.interface";
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from "@nestjs/swagger";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { AgenciesService } from "./agencies.service";
import type { ImageFile } from "../../common/storage/r2-storage.service";
import { UpdateAgencyDto } from "./dto/update-agency.dto";
import {
  AgencyPropertiesQueryDto,
  ArchivePropertyDto,
  CreateAgencyInvitationDto,
  SchedulePublicationDto,
  UpdateAgencyMemberRoleDto,
  UpdateAgencyMemberStatusDto,
} from "./dto/agency-team.dto";
import {
  CreateAgencyLocationDto,
  UpdateAgencyLocationDto,
  UpdateAgencyLogoDto,
} from "./dto/agency-profile.dto";

const PROFILE_IMAGE_UPLOAD_OPTIONS: MulterOptions = {
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, callback) => {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.mimetype)) {
      callback(new BadRequestException("Only JPEG, PNG and WebP images are accepted"), false);
      return;
    }
    callback(null, true);
  },
};

@ApiTags("agencies")
@Controller("agencies")
export class AgenciesController {
  constructor(private readonly agenciesService: AgenciesService) {}

  @Get("invitations/:token")
  @ApiOperation({ summary: "Validate an agency invitation" })
  getInvitation(@Param("token") token: string) {
    return this.agenciesService.getInvitation(token);
  }

  @Post("invitations/:token/accept")
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: "Accept an agency invitation" })
  acceptInvitation(@Req() req: any, @Param("token") token: string) {
    return this.agenciesService.acceptInvitation(
      req.user?.userId ?? req.user?.sub,
      token,
    );
  }

  @Get(":slug/public")
  @ApiOperation({ summary: "Get a verified partner agency public profile" })
  findPublic(@Param("slug") slug: string) {
    return this.agenciesService.findPublicBySlug(slug);
  }

  @Get("me")
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: "Get the current user's agency" })
  findMine(@Req() req: any) {
    return this.agenciesService.findMine(req.user?.userId ?? req.user?.sub);
  }

  @Get("me/context")
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: "Get agency dashboard context and quotas" })
  getContext(@Req() req: any) {
    return this.agenciesService.getContext(req.user?.userId ?? req.user?.sub);
  }

  @Patch("me")
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: "Update the current user's agency" })
  updateMine(@Req() req: any, @Body() dto: UpdateAgencyDto) {
    return this.agenciesService.updateMine(
      req.user?.userId ?? req.user?.sub,
      dto,
    );
  }

  @Post("me/logo")
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  updateLogo(@Req() req: any, @Body() dto: UpdateAgencyLogoDto) {
    return this.agenciesService.updateLogo(
      req.user?.userId ?? req.user?.sub,
      dto,
    );
  }

  @Post("me/logo/upload")
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiConsumes("multipart/form-data")
  @UseInterceptors(FileInterceptor("file", PROFILE_IMAGE_UPLOAD_OPTIONS))
  @ApiOperation({ summary: "Upload the agency logo to Cloudflare R2" })
  uploadLogo(@Req() req: any, @UploadedFile() file: ImageFile) {
    if (!file) throw new BadRequestException("An image file is required");
    return this.agenciesService.uploadLogo(req.user?.userId ?? req.user?.sub, file);
  }

  @Delete("me/logo")
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  removeLogo(@Req() req: any) {
    return this.agenciesService.removeLogo(req.user?.userId ?? req.user?.sub);
  }

  @Get("me/locations")
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  listLocations(@Req() req: any) {
    return this.agenciesService.listLocations(
      req.user?.userId ?? req.user?.sub,
    );
  }

  @Post("me/locations")
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  createLocation(@Req() req: any, @Body() dto: CreateAgencyLocationDto) {
    return this.agenciesService.createLocation(
      req.user?.userId ?? req.user?.sub,
      dto,
    );
  }

  @Patch("me/locations/:locationId")
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  updateLocation(
    @Req() req: any,
    @Param("locationId") locationId: string,
    @Body() dto: UpdateAgencyLocationDto,
  ) {
    return this.agenciesService.updateLocation(
      req.user?.userId ?? req.user?.sub,
      locationId,
      dto,
    );
  }

  @Delete("me/locations/:locationId")
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  removeLocation(@Req() req: any, @Param("locationId") locationId: string) {
    return this.agenciesService.removeLocation(
      req.user?.userId ?? req.user?.sub,
      locationId,
    );
  }

  @Get("me/dashboard")
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  getDashboard(@Req() req: any, @Query("period") period?: string) {
    return this.agenciesService.getDashboard(
      req.user?.userId ?? req.user?.sub,
      period,
    );
  }

  @Get("me/members")
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  listMembers(@Req() req: any) {
    return this.agenciesService.listMembers(req.user?.userId ?? req.user?.sub);
  }

  @Post("me/invitations")
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  inviteMember(@Req() req: any, @Body() dto: CreateAgencyInvitationDto) {
    return this.agenciesService.inviteMember(
      req.user?.userId ?? req.user?.sub,
      dto,
    );
  }

  @Get("me/invitations")
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  listInvitations(@Req() req: any) {
    return this.agenciesService.listInvitations(
      req.user?.userId ?? req.user?.sub,
    );
  }

  @Post("me/invitations/:id/resend")
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  resendInvitation(@Req() req: any, @Param("id") id: string) {
    return this.agenciesService.resendInvitation(
      req.user?.userId ?? req.user?.sub,
      id,
    );
  }

  @Delete("me/invitations/:id")
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  revokeInvitation(@Req() req: any, @Param("id") id: string) {
    return this.agenciesService.revokeInvitation(
      req.user?.userId ?? req.user?.sub,
      id,
    );
  }

  @Patch("me/members/:memberId/role")
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  updateMemberRole(
    @Req() req: any,
    @Param("memberId") id: string,
    @Body() dto: UpdateAgencyMemberRoleDto,
  ) {
    return this.agenciesService.updateMemberRole(
      req.user?.userId ?? req.user?.sub,
      id,
      dto,
    );
  }

  @Patch("me/members/:memberId/status")
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  updateMemberStatus(
    @Req() req: any,
    @Param("memberId") id: string,
    @Body() dto: UpdateAgencyMemberStatusDto,
  ) {
    return this.agenciesService.updateMemberStatus(
      req.user?.userId ?? req.user?.sub,
      id,
      dto,
    );
  }

  @Delete("me/members/:memberId")
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  removeMember(@Req() req: any, @Param("memberId") id: string) {
    return this.agenciesService.removeMember(
      req.user?.userId ?? req.user?.sub,
      id,
    );
  }

  @Get("me/properties")
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  listProperties(@Req() req: any, @Query() dto: AgencyPropertiesQueryDto) {
    return this.agenciesService.listProperties(
      req.user?.userId ?? req.user?.sub,
      dto,
    );
  }

  @Get("me/moderation-history")
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  moderationHistory(@Req() req: any) {
    return this.agenciesService.moderationHistory(
      req.user?.userId ?? req.user?.sub,
    );
  }

  @Get("me/property-duplicates")
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  propertyDuplicates(@Req() req: any) {
    return this.agenciesService.propertyDuplicates(
      req.user?.userId ?? req.user?.sub,
    );
  }

  @Post("me/properties/:id/duplicate")
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  duplicateProperty(@Req() req: any, @Param("id") id: string) {
    return this.agenciesService.duplicateProperty(
      req.user?.userId ?? req.user?.sub,
      id,
    );
  }

  @Post("me/properties/:id/archive")
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  archiveProperty(
    @Req() req: any,
    @Param("id") id: string,
    @Body() dto: ArchivePropertyDto,
  ) {
    return this.agenciesService.archiveProperty(
      req.user?.userId ?? req.user?.sub,
      id,
      dto,
    );
  }

  @Delete("me/properties/:id")
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  deleteProperty(@Req() req: any, @Param("id") id: string) {
    return this.agenciesService.deleteProperty(
      req.user?.userId ?? req.user?.sub,
      id,
    );
  }

  @Post("me/properties/:id/schedule-publication")
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  schedulePublication(
    @Req() req: any,
    @Param("id") id: string,
    @Body() dto: SchedulePublicationDto,
  ) {
    return this.agenciesService.schedulePublication(
      req.user?.userId ?? req.user?.sub,
      id,
      dto,
    );
  }

  @Get("me/properties/:id/quality-report")
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  qualityReport(@Req() req: any, @Param("id") id: string) {
    return this.agenciesService.getQualityReport(
      req.user?.userId ?? req.user?.sub,
      id,
    );
  }

  @Post("me/properties/:id/duplicates/:duplicateId/resolve")
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  resolveDuplicate(
    @Req() req: any,
    @Param("id") id: string,
    @Param("duplicateId") duplicateId: string,
  ) {
    return this.agenciesService.resolveDuplicate(
      req.user?.userId ?? req.user?.sub,
      id,
      duplicateId,
    );
  }
}
