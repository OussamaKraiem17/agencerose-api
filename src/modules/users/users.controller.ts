import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { InternalRole } from "@prisma/client";
import { Roles } from "../../common/decorators/roles.decorator";
import { RolesGuard } from "../../common/guards/roles.guard";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { UsersService } from "./users.service";
import { AgentRequestDto } from "./dto/agent-request.dto";
import { UpdateProfileDto } from "./dto/update-profile.dto";
import { AddRoleDto } from "./dto/add-role.dto";
import { PromoterRequestDto } from "./dto/promoter-request.dto";
import { ChangePasswordDto } from "./dto/change-password.dto";

@ApiTags("users")
@Controller("users")
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get("me")
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: "Get current user profile" })
  getMe(@Req() req: any) {
    const userId = req.user?.userId ?? req.user?.sub;
    return this.usersService.findById(userId);
  }

  @Patch("me")
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: "Update current user profile" })
  updateMe(@Req() req: any, @Body() dto: UpdateProfileDto) {
    const userId = req.user?.userId ?? req.user?.sub;
    return this.usersService.updateProfile(userId, dto);
  }

  @Post("me/owner-profile")
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: "Create an owner profile for the current user" })
  createOwnerProfile(@Req() req: any) {
    const userId = req.user?.userId ?? req.user?.sub;
    return this.usersService.createOwnerProfile(userId);
  }

  @Post("me/change-password")
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: "Change the current user password" })
  changePassword(@Req() req: any, @Body() dto: ChangePasswordDto) {
    const userId = req.user?.userId ?? req.user?.sub;
    return this.usersService.changePassword(
      userId,
      dto.currentPassword,
      dto.newPassword,
    );
  }

  @Get("me/export")
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: "Export all personal data for the current user" })
  exportMe(@Req() req: any) {
    const userId = req.user?.userId ?? req.user?.sub;
    return this.usersService.exportPersonalData(userId);
  }

  @Post("me/agent-request")
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: "Submit an agent verification request" })
  submitAgentRequest(@Req() req: any, @Body() dto: AgentRequestDto) {
    const userId = req.user?.userId ?? req.user?.sub;
    return this.usersService.submitAgentRequest(userId, dto);
  }

  @Post("me/promoter-request")
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: "Submit a promoter verification request" })
  submitPromoterRequest(@Req() req: any, @Body() dto: PromoterRequestDto) {
    const userId = req.user?.userId ?? req.user?.sub;
    return this.usersService.submitPromoterRequest(userId, dto.companyName);
  }

  @Post(":id/roles")
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(InternalRole.ADMIN, InternalRole.SUPER_ADMIN)
  @ApiOperation({ summary: "Assign an external role after verification" })
  assignRole(@Param("id") targetUserId: string, @Body() dto: AddRoleDto) {
    return this.usersService.assignRole(targetUserId, dto.role);
  }

  @Delete("me")
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: "Soft delete current user" })
  deleteMe(@Req() req: any) {
    const userId = req.user?.userId ?? req.user?.sub;
    return this.usersService.softDelete(userId);
  }
}
