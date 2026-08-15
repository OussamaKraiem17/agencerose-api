import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { AgenciesService } from "./agencies.service";
import {
  ArchivePropertyDto,
  SchedulePublicationDto,
} from "./dto/agency-team.dto";

@ApiTags("agency-properties")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller("properties")
export class AgencyPropertiesController {
  constructor(private readonly agenciesService: AgenciesService) {}

  @Post(":id/duplicate")
  duplicate(@Req() req: any, @Param("id") id: string) {
    return this.agenciesService.duplicateProperty(
      req.user?.userId ?? req.user?.sub,
      id,
    );
  }

  @Post(":id/archive")
  archive(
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

  @Delete(":id")
  remove(@Req() req: any, @Param("id") id: string) {
    return this.agenciesService.deleteProperty(
      req.user?.userId ?? req.user?.sub,
      id,
    );
  }

  @Post(":id/schedule-publication")
  schedule(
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

  @Get(":id/quality-report")
  qualityReport(@Req() req: any, @Param("id") id: string) {
    return this.agenciesService.getQualityReport(
      req.user?.userId ?? req.user?.sub,
      id,
    );
  }

  @Post(":id/duplicates/:duplicateId/resolve")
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
