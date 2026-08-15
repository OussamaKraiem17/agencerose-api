import { Body, Controller, Get, Patch, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { NotificationsService } from "./notifications.service";
import { UpdatePreferencesDto } from "./dto/update-preferences.dto";

@ApiTags("notifications")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller("notifications")
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get("preferences")
  @ApiOperation({ summary: "Get current notification preferences" })
  getPreferences(@Req() req: any) {
    return this.notificationsService.getPreferences(
      req.user?.userId ?? req.user?.sub,
    );
  }

  @Patch("preferences")
  @ApiOperation({ summary: "Update current notification preferences" })
  updatePreferences(@Req() req: any, @Body() dto: UpdatePreferencesDto) {
    return this.notificationsService.updatePreferences(
      req.user?.userId ?? req.user?.sub,
      dto,
    );
  }
}
