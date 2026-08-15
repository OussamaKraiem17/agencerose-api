import { Body, Controller, Get, Param, Post } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { AdminService } from "./admin.service";
import { AcceptInternalInvitationDto } from "./dto/internal-staff.dto";

@ApiTags("internal-invitations")
@Controller("internal-invitations")
export class InternalInvitationsController {
  constructor(private readonly adminService: AdminService) {}

  @Get(":token")
  @ApiOperation({ summary: "Validate an internal staff invitation" })
  getInvitation(@Param("token") token: string) {
    return this.adminService.getStaffInvitation(token);
  }

  @Post(":token/accept")
  @ApiOperation({ summary: "Create an internal staff account from an invitation" })
  acceptInvitation(
    @Param("token") token: string,
    @Body() dto: AcceptInternalInvitationDto,
  ) {
    return this.adminService.acceptStaffInvitation(token, dto);
  }
}
