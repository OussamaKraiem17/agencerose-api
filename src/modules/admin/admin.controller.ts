import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { InternalRole } from "@prisma/client";
import { Roles } from "../../common/decorators/roles.decorator";
import { RolesGuard } from "../../common/guards/roles.guard";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { AdminService } from "./admin.service";
import { AdminPropertyQueryDto } from "./dto/admin-property-query.dto";
import { ModeratePropertyDto } from "./dto/moderate-property.dto";
import {
  CreateInternalInvitationDto,
  UpdateInternalRoleDto,
  UpdateInternalStatusDto,
} from "./dto/internal-staff.dto";
import { AssignPropertyModerationDto } from "./dto/assign-property-moderation.dto";
import { CreateAdminAgencyDto } from "./dto/create-admin-agency.dto";
import { AdminCrmClientQueryDto } from "./dto/admin-crm-client-query.dto";
import { AdminAuditQueryDto } from "./dto/admin-audit-query.dto";
import {
  AdminCrmFollowUpQueryDto,
  CreateAdminCrmFollowUpDto,
} from "./dto/admin-crm-follow-up.dto";
import { AdminPromoterMessageDto } from "./dto/admin-promoter-message.dto";

@ApiTags("admin")
@ApiBearerAuth()
@Controller("admin")
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(InternalRole.ADMIN, InternalRole.SUPER_ADMIN)
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Get("staff")
  @Roles(InternalRole.SUPER_ADMIN)
  @ApiOperation({ summary: "List internal staff and pending invitations" })
  listStaff() {
    return this.adminService.listStaff();
  }

  @Post("staff/invitations")
  @Roles(InternalRole.SUPER_ADMIN)
  @ApiOperation({ summary: "Invite a new internal staff member" })
  inviteStaff(@Req() req: any, @Body() dto: CreateInternalInvitationDto) {
    return this.adminService.inviteStaff(
      req.user?.userId ?? req.user?.sub,
      dto,
    );
  }

  @Post("staff/invitations/:id/resend")
  @Roles(InternalRole.SUPER_ADMIN)
  resendStaffInvitation(@Req() req: any, @Param("id") id: string) {
    return this.adminService.resendStaffInvitation(
      req.user?.userId ?? req.user?.sub,
      id,
    );
  }

  @Delete("staff/invitations/:id")
  @Roles(InternalRole.SUPER_ADMIN)
  revokeStaffInvitation(@Req() req: any, @Param("id") id: string) {
    return this.adminService.revokeStaffInvitation(
      req.user?.userId ?? req.user?.sub,
      id,
    );
  }

  @Patch("staff/:id/role")
  @Roles(InternalRole.SUPER_ADMIN)
  updateStaffRole(
    @Req() req: any,
    @Param("id") id: string,
    @Body() dto: UpdateInternalRoleDto,
  ) {
    return this.adminService.updateStaffRole(
      req.user?.userId ?? req.user?.sub,
      id,
      dto,
    );
  }

  @Patch("staff/:id/status")
  @Roles(InternalRole.SUPER_ADMIN)
  updateStaffStatus(
    @Req() req: any,
    @Param("id") id: string,
    @Body() dto: UpdateInternalStatusDto,
  ) {
    return this.adminService.updateStaffStatus(
      req.user?.userId ?? req.user?.sub,
      id,
      dto,
    );
  }

  @Delete("staff/:id")
  @Roles(InternalRole.SUPER_ADMIN)
  removeStaff(@Req() req: any, @Param("id") id: string) {
    return this.adminService.removeStaff(req.user?.userId ?? req.user?.sub, id);
  }

  @Get("dashboard")
  @ApiOperation({
    summary: "Get the complete platform administration dashboard",
  })
  getDashboard(@Query("days") days?: string) {
    return this.adminService.getDashboard(days);
  }

  @Get("properties")
  @ApiOperation({ summary: "List property submissions waiting for moderation" })
  listProperties(@Query() query: AdminPropertyQueryDto) {
    return this.adminService.listProperties(query);
  }

  @Get("properties/:id")
  @ApiOperation({ summary: "Get a property submission for moderation" })
  getProperty(@Param("id") id: string) {
    return this.adminService.getProperty(id);
  }

  @Post("properties/:id/moderate")
  @ApiOperation({
    summary: "Approve, request correction, or reject a property",
  })
  moderateProperty(
    @Req() req: any,
    @Param("id") id: string,
    @Body() dto: ModeratePropertyDto,
  ) {
    return this.adminService.moderateProperty(
      id,
      req.user?.userId ?? req.user?.sub,
      dto,
    );
  }

  @Patch("properties/:id/assignment")
  @ApiOperation({
    summary: "Assign a property moderation review to an internal CRM member",
  })
  assignPropertyModeration(
    @Req() req: any,
    @Param("id") id: string,
    @Body() dto: AssignPropertyModerationDto,
  ) {
    return this.adminService.assignPropertyModeration(
      id,
      req.user?.userId ?? req.user?.sub,
      dto.assigneeId ?? null,
    );
  }

  @Get("users")
  listUsers(@Query("q") q?: string, @Query("role") role?: string) {
    return this.adminService.listUsers(q, role);
  }

  @Get("promoter-requests")
  @ApiOperation({ summary: "List promoter badge requests" })
  listPromoterRequests(@Query("status") status?: string) {
    return this.adminService.listPromoterRequests(status);
  }

  @Post("promoter-requests/:userId/approve")
  @ApiOperation({ summary: "Approve a promoter badge request" })
  approvePromoterRequest(@Req() req: any, @Param("userId") userId: string) {
    return this.adminService.approvePromoterRequest(
      userId,
      req.user?.userId ?? req.user?.sub,
    );
  }

  @Post("promoter-requests/:userId/reject")
  @ApiOperation({ summary: "Reject a promoter badge request" })
  rejectPromoterRequest(@Req() req: any, @Param("userId") userId: string) {
    return this.adminService.rejectPromoterRequest(
      userId,
      req.user?.userId ?? req.user?.sub,
    );
  }

  @Get("commissionnaire-requests")
  @ApiOperation({ summary: "List commissionnaire partnership requests" })
  listCommissionnaireRequests(@Query("status") status?: string) {
    return this.adminService.listCommissionnaireRequests(status);
  }

  @Post("commissionnaire-requests/:userId/approve")
  @ApiOperation({ summary: "Approve a commissionnaire partnership request" })
  approveCommissionnaireRequest(@Req() req: any, @Param("userId") userId: string) {
    return this.adminService.approveCommissionnaireRequest(
      userId,
      req.user?.userId ?? req.user?.sub,
    );
  }

  @Post("commissionnaire-requests/:userId/reject")
  @ApiOperation({ summary: "Reject a commissionnaire partnership request" })
  rejectCommissionnaireRequest(@Req() req: any, @Param("userId") userId: string) {
    return this.adminService.rejectCommissionnaireRequest(
      userId,
      req.user?.userId ?? req.user?.sub,
    );
  }

  @Post("promoter-requests/:userId/messages")
  @ApiOperation({ summary: "Send a message to a promoter" })
  sendPromoterMessage(
    @Req() req: any,
    @Param("userId") userId: string,
    @Body() dto: AdminPromoterMessageDto,
  ) {
    return this.adminService.sendPromoterMessage(
      req.user?.userId ?? req.user?.sub,
      userId,
      dto,
    );
  }

  @Get("crm-clients")
  @ApiOperation({ summary: "List all internal CRM clients for administration" })
  listCrmClients(@Query() query: AdminCrmClientQueryDto) {
    return this.adminService.listCrmClients(query);
  }

  @Get("crm-follow-ups")
  listCrmFollowUps(@Query() query: AdminCrmFollowUpQueryDto) {
    return this.adminService.listCrmFollowUps(query);
  }

  @Get("crm-follow-ups/options")
  getCrmFollowUpOptions() {
    return this.adminService.getCrmFollowUpOptions();
  }

  @Post("crm-follow-ups")
  createCrmFollowUp(@Req() req: any, @Body() dto: CreateAdminCrmFollowUpDto) {
    return this.adminService.createCrmFollowUp(
      req.user?.userId ?? req.user?.sub,
      dto,
    );
  }

  @Get("agencies")
  listAgencies() {
    return this.adminService.listAgencies();
  }

  @Post("agencies")
  @ApiOperation({ summary: "Create an automatically verified agency account" })
  createAgency(@Req() req: any, @Body() dto: CreateAdminAgencyDto) {
    return this.adminService.createAgency(
      req.user?.userId ?? req.user?.sub,
      dto,
    );
  }

  @Get("audit")
  listAudit(@Query() query: AdminAuditQueryDto) {
    return this.adminService.listAudit(query);
  }

  @Get("support")
  listSupport() {
    return this.adminService.listSupport();
  }

  @Get("reports")
  listReports() {
    return this.adminService.listReports();
  }

  @Get("content")
  listContent() {
    return this.adminService.listContent();
  }

  @Get("tasks")
  listTasks() {
    return this.adminService.listTasks();
  }

  @Get("moderation-history")
  listModerationHistory() {
    return this.adminService.listModerationHistory();
  }
}
