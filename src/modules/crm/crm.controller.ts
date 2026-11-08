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
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { Throttle } from "@nestjs/throttler";
import { RATE_LIMITS } from "../../config/rate-limit";
import { CrmService } from "./crm.service";
import { CreateLeadDto } from "./dto/create-lead.dto";
import { ListLeadsDto } from "./dto/list-leads.dto";
import { UpdateLeadDto } from "./dto/update-lead.dto";
import { CreatePublicLeadDto } from "./dto/create-public-lead.dto";
import {
  CreateAgencyContactDto,
  ListAgencyContactsDto,
  UpdateAgencyContactDto,
} from "./dto/agency-contact.dto";
import {
  CreateInternalCrmClientDto,
  ListInternalCrmClientsDto,
  UpdateInternalCrmClientDto,
} from "./dto/internal-crm-client.dto";
import { ForbiddenRoles, Roles } from "../../common/decorators/roles.decorator";
import { RolesGuard } from "../../common/guards/roles.guard";
import {
  CreateAgencyDealDto,
  CreateAgencyTaskDto,
  CreateAgencyViewingDto,
  CreateAttendanceDto,
  CreateCommissionPaymentDto,
  ListOperationsDto,
  UpdateAgencyDealDto,
  UpdateAgencyTaskDto,
  UpdateAgencyViewingDto,
  UpsertCommissionDto,
} from "./dto/crm-operations.dto";
import { MatchingService } from "./matching.service";
import { MatchingQueryDto } from "./dto/matching.dto";
import {
  CreateInternalCrmNoteDto,
  ListInternalCrmNotesDto,
  UpdateInternalCrmNoteDto,
} from "./dto/internal-crm-note.dto";
import {
  CreateInternalCrmFollowUpDto,
  ListInternalCrmFollowUpsDto,
  UpdateInternalCrmFollowUpDto,
} from "./dto/internal-crm-follow-up.dto";
import { CrmModeratePropertyDto } from "./dto/crm-moderate-property.dto";
import { CrmModerationQueryDto } from "./dto/crm-moderation-query.dto";
import { CreateInternalCrmOwnerDto } from "./dto/create-internal-crm-owner.dto";
import { Audit } from "../../common/decorators/audit.decorator";
import { CreatePropertyDto } from "../properties/dto/create-property.dto";
import { UpdatePropertyDto } from "../properties/dto/update-property.dto";
import { CrmPropertiesQueryDto } from "./dto/crm-properties-query.dto";

@ApiTags("crm")
@ApiBearerAuth()
@ForbiddenRoles("ADMIN", "SUPER_ADMIN")
@Audit("CRM", { internalOnly: true })
@Controller("crm")
export class CrmController {
  constructor(
    private readonly crm: CrmService,
    private readonly matching: MatchingService,
  ) {}

  private internalAccess(req: any) {
    const internalRole = req.user?.internalRole;
    const roleValues = Array.isArray(req.user?.roles)
      ? req.user.roles.map((role: any) =>
          typeof role === "string" ? role : (role?.role ?? role?.name),
        )
      : [];
    return {
      userId: req.user?.userId ?? req.user?.sub,
      canViewAll:
        [internalRole, ...roleValues].includes("ADMIN") ||
        [internalRole, ...roleValues].includes("SUPER_ADMIN"),
    };
  }

  @Get("internal/dashboard")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("MANAGER", "MODERATOR", "FINANCE", "ADMIN", "SUPER_ADMIN")
  internalDashboard(@Req() req: any, @Query("scope") scope?: string) {
    const access = this.internalAccess(req);
    if (scope === "mine") access.canViewAll = false;
    return this.crm.getInternalDashboard(access);
  }

  @Get("internal/moderation/properties")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("MANAGER", "MODERATOR", "FINANCE", "ADMIN", "SUPER_ADMIN")
  listModerationProperties(
    @Req() req: any,
    @Query() query: CrmModerationQueryDto,
  ) {
    return this.crm.listModerationProperties(
      this.internalAccess(req),
      query.status,
    );
  }

  @Post("internal/moderation/properties/:id/decision")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("MANAGER", "MODERATOR", "FINANCE", "ADMIN", "SUPER_ADMIN")
  moderateAssignedProperty(
    @Req() req: any,
    @Param("id") id: string,
    @Body() dto: CrmModeratePropertyDto,
  ) {
    return this.crm.moderateAssignedProperty(this.internalAccess(req), id, dto);
  }

  @Get("internal/properties")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("MANAGER", "MODERATOR", "FINANCE", "ADMIN", "SUPER_ADMIN")
  @ForbiddenRoles()
  listInternalProperties(@Query() query: CrmPropertiesQueryDto) {
    return this.crm.listInternalProperties(query);
  }

  @Post("internal/properties")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("MANAGER", "MODERATOR", "FINANCE", "ADMIN", "SUPER_ADMIN")
  createPublishedProperty(@Req() req: any, @Body() dto: CreatePropertyDto) {
    return this.crm.createPublishedProperty(this.internalAccess(req), dto);
  }

  @Patch("internal/properties/:id")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("MANAGER", "MODERATOR", "FINANCE", "ADMIN", "SUPER_ADMIN")
  @ForbiddenRoles()
  updateInternalProperty(
    @Req() req: any,
    @Param("id") id: string,
    @Body() dto: UpdatePropertyDto,
  ) {
    return this.crm.updateInternalProperty(this.internalAccess(req), id, dto);
  }

  @Post("internal/properties/:id/archive")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("MANAGER", "MODERATOR", "FINANCE", "ADMIN", "SUPER_ADMIN")
  @ForbiddenRoles()
  archiveInternalProperty(
    @Req() req: any,
    @Param("id") id: string,
    @Body("reason") reason?: string,
  ) {
    return this.crm.archiveInternalProperty(
      this.internalAccess(req),
      id,
      reason,
    );
  }

  @Delete("internal/properties/:id")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("MANAGER", "MODERATOR", "FINANCE", "ADMIN", "SUPER_ADMIN")
  @ForbiddenRoles()
  deleteInternalProperty(@Req() req: any, @Param("id") id: string) {
    return this.crm.deleteInternalProperty(this.internalAccess(req), id);
  }

  @Get("internal/owners")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("MANAGER", "MODERATOR", "FINANCE", "ADMIN", "SUPER_ADMIN")
  listInternalOwners() {
    return this.crm.listInternalOwners();
  }

  @Get("internal/owners/available-properties")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("MANAGER", "MODERATOR", "FINANCE", "ADMIN", "SUPER_ADMIN")
  listAvailableOwnerProperties() {
    return this.crm.listAvailableOwnerProperties();
  }

  @Post("internal/owners")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("MANAGER", "MODERATOR", "FINANCE", "ADMIN", "SUPER_ADMIN")
  createInternalOwner(@Req() req: any, @Body() dto: CreateInternalCrmOwnerDto) {
    return this.crm.createInternalOwner(this.internalAccess(req), dto);
  }

  @Get("internal/matching/options")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("MANAGER", "MODERATOR", "FINANCE", "ADMIN", "SUPER_ADMIN")
  matchingOptions(@Req() req: any) {
    return this.matching.options(this.internalAccess(req));
  }

  @Get("internal/matching/clients/:clientId/properties")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("MANAGER", "MODERATOR", "FINANCE", "ADMIN", "SUPER_ADMIN")
  propertiesForClient(
    @Req() req: any,
    @Param("clientId") clientId: string,
    @Query() query: MatchingQueryDto,
  ) {
    return this.matching.propertiesForClient(
      this.internalAccess(req),
      clientId,
      query,
    );
  }

  @Get("internal/matching/properties/:propertyId/clients")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("MANAGER", "MODERATOR", "FINANCE", "ADMIN", "SUPER_ADMIN")
  clientsForProperty(
    @Req() req: any,
    @Param("propertyId") propertyId: string,
    @Query() query: MatchingQueryDto,
  ) {
    return this.matching.clientsForProperty(
      this.internalAccess(req),
      propertyId,
      query,
    );
  }

  @Get("internal/matching/clients/:clientId/properties/:propertyId")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("MANAGER", "MODERATOR", "FINANCE", "ADMIN", "SUPER_ADMIN")
  matchPair(
    @Req() req: any,
    @Param("clientId") clientId: string,
    @Param("propertyId") propertyId: string,
  ) {
    return this.matching.pair(this.internalAccess(req), clientId, propertyId);
  }

  @Get("internal/notes")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("MANAGER", "MODERATOR", "FINANCE", "ADMIN", "SUPER_ADMIN")
  listInternalNotes(@Req() req: any, @Query() dto: ListInternalCrmNotesDto) {
    return this.crm.listInternalNotes(this.internalAccess(req), dto);
  }

  @Post("internal/notes")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("MANAGER", "MODERATOR", "FINANCE", "ADMIN", "SUPER_ADMIN")
  createInternalNote(@Req() req: any, @Body() dto: CreateInternalCrmNoteDto) {
    return this.crm.createInternalNote(this.internalAccess(req), dto);
  }

  @Patch("internal/notes/:id")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("MANAGER", "MODERATOR", "FINANCE", "ADMIN", "SUPER_ADMIN")
  updateInternalNote(
    @Req() req: any,
    @Param("id") id: string,
    @Body() dto: UpdateInternalCrmNoteDto,
  ) {
    return this.crm.updateInternalNote(this.internalAccess(req), id, dto);
  }

  @Delete("internal/notes/:id")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("MANAGER", "MODERATOR", "FINANCE", "ADMIN", "SUPER_ADMIN")
  deleteInternalNote(@Req() req: any, @Param("id") id: string) {
    return this.crm.deleteInternalNote(this.internalAccess(req), id);
  }

  @Get("internal/follow-ups")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("MANAGER", "MODERATOR", "FINANCE", "ADMIN", "SUPER_ADMIN")
  listInternalFollowUps(
    @Req() req: any,
    @Query() dto: ListInternalCrmFollowUpsDto,
  ) {
    return this.crm.listInternalFollowUps(this.internalAccess(req), dto);
  }

  @Post("internal/follow-ups")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("MANAGER", "MODERATOR", "FINANCE", "ADMIN", "SUPER_ADMIN")
  createInternalFollowUp(
    @Req() req: any,
    @Body() dto: CreateInternalCrmFollowUpDto,
  ) {
    return this.crm.createInternalFollowUp(this.internalAccess(req), dto);
  }

  @Patch("internal/follow-ups/:id")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("MANAGER", "MODERATOR", "FINANCE", "ADMIN", "SUPER_ADMIN")
  updateInternalFollowUp(
    @Req() req: any,
    @Param("id") id: string,
    @Body() dto: UpdateInternalCrmFollowUpDto,
  ) {
    return this.crm.updateInternalFollowUp(this.internalAccess(req), id, dto);
  }

  @Delete("internal/follow-ups/:id")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("MANAGER", "MODERATOR", "FINANCE", "ADMIN", "SUPER_ADMIN")
  deleteInternalFollowUp(@Req() req: any, @Param("id") id: string) {
    return this.crm.deleteInternalFollowUp(this.internalAccess(req), id);
  }

  @Get("internal/clients")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("MANAGER", "MODERATOR", "FINANCE", "ADMIN", "SUPER_ADMIN")
  listInternalClients(
    @Req() req: any,
    @Query() dto: ListInternalCrmClientsDto,
  ) {
    return this.crm.listInternalClients(this.internalAccess(req), dto);
  }

  @Get("internal/clients-archived")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("MANAGER", "MODERATOR", "FINANCE", "ADMIN", "SUPER_ADMIN")
  listArchivedInternalClients(@Req() req: any, @Query("query") query?: string) {
    return this.crm.listArchivedInternalClients(
      this.internalAccess(req),
      query,
    );
  }

  @Post("internal/clients/:id/restore")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("MANAGER", "MODERATOR", "FINANCE", "ADMIN", "SUPER_ADMIN")
  restoreInternalClient(@Req() req: any, @Param("id") id: string) {
    return this.crm.restoreInternalClient(this.internalAccess(req), id);
  }

  @Get("internal/properties-archived")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("MANAGER", "MODERATOR", "FINANCE", "ADMIN", "SUPER_ADMIN")
  listArchivedProperties() {
    return this.crm.listArchivedProperties();
  }

  @Post("internal/properties/:id/restore")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("MANAGER", "MODERATOR", "FINANCE", "ADMIN", "SUPER_ADMIN")
  restoreArchivedProperty(@Req() req: any, @Param("id") id: string) {
    return this.crm.restoreArchivedProperty(this.internalAccess(req), id);
  }

  @Post("internal/clients")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("MANAGER", "MODERATOR", "FINANCE", "ADMIN", "SUPER_ADMIN")
  createInternalClient(
    @Req() req: any,
    @Body() dto: CreateInternalCrmClientDto,
  ) {
    return this.crm.createInternalClient(this.internalAccess(req), dto);
  }

  @Patch("internal/clients/:id")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("MANAGER", "MODERATOR", "FINANCE", "ADMIN", "SUPER_ADMIN")
  updateInternalClient(
    @Req() req: any,
    @Param("id") id: string,
    @Body() dto: UpdateInternalCrmClientDto,
  ) {
    return this.crm.updateInternalClient(this.internalAccess(req), id, dto);
  }

  @Post("internal/clients/:id/archive")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("MANAGER", "MODERATOR", "FINANCE", "ADMIN", "SUPER_ADMIN")
  archiveInternalClient(@Req() req: any, @Param("id") id: string) {
    return this.crm.archiveInternalClient(this.internalAccess(req), id);
  }

  @Delete("internal/clients/:id")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("MANAGER", "MODERATOR", "FINANCE", "ADMIN", "SUPER_ADMIN")
  deleteInternalClient(@Req() req: any, @Param("id") id: string) {
    return this.crm.deleteInternalClient(this.internalAccess(req), id);
  }

  @Get("contacts")
  @UseGuards(JwtAuthGuard)
  listContacts(@Req() req: any, @Query() dto: ListAgencyContactsDto) {
    return this.crm.listContacts(req.user?.userId ?? req.user?.sub, dto);
  }

  @Post("contacts")
  @UseGuards(JwtAuthGuard)
  createContact(@Req() req: any, @Body() dto: CreateAgencyContactDto) {
    return this.crm.createContact(req.user?.userId ?? req.user?.sub, dto);
  }

  @Patch("contacts/:id")
  @UseGuards(JwtAuthGuard)
  updateContact(
    @Req() req: any,
    @Param("id") id: string,
    @Body() dto: UpdateAgencyContactDto,
  ) {
    return this.crm.updateContact(req.user?.userId ?? req.user?.sub, id, dto);
  }

  @Delete("contacts/:id")
  @UseGuards(JwtAuthGuard)
  deleteContact(@Req() req: any, @Param("id") id: string) {
    return this.crm.deleteContact(req.user?.userId ?? req.user?.sub, id);
  }

  @Get("leads")
  @UseGuards(JwtAuthGuard)
  list(@Req() req: any, @Query() dto: ListLeadsDto) {
    return this.crm.list(req.user?.userId ?? req.user?.sub, dto);
  }

  @Post("leads")
  @UseGuards(JwtAuthGuard)
  create(@Req() req: any, @Body() dto: CreateLeadDto) {
    return this.crm.create(req.user?.userId ?? req.user?.sub, dto);
  }

  @Post("leads/public")
  @Throttle({ default: RATE_LIMITS.publicLead })
  createPublic(@Body() dto: CreatePublicLeadDto) {
    return this.crm.createAutomatic({
      propertyId: dto.propertyId,
      source: dto.source,
      fullName: dto.fullName,
      email: dto.email,
      phone: dto.phone,
      message: dto.message,
    });
  }

  @Patch("leads/:id")
  @UseGuards(JwtAuthGuard)
  update(@Req() req: any, @Param("id") id: string, @Body() dto: UpdateLeadDto) {
    return this.crm.update(req.user?.userId ?? req.user?.sub, id, dto);
  }

  @Get("deals")
  @UseGuards(JwtAuthGuard)
  listDeals(@Req() req: any, @Query() dto: ListOperationsDto) {
    return this.crm.listDeals(req.user?.userId ?? req.user?.sub, dto);
  }
  @Post("deals")
  @UseGuards(JwtAuthGuard)
  createDeal(@Req() req: any, @Body() dto: CreateAgencyDealDto) {
    return this.crm.createDeal(req.user?.userId ?? req.user?.sub, dto);
  }
  @Patch("deals/:id")
  @UseGuards(JwtAuthGuard)
  updateDeal(
    @Req() req: any,
    @Param("id") id: string,
    @Body() dto: UpdateAgencyDealDto,
  ) {
    return this.crm.updateDeal(req.user?.userId ?? req.user?.sub, id, dto);
  }

  @Get("viewings")
  @UseGuards(JwtAuthGuard)
  listViewings(@Req() req: any, @Query() dto: ListOperationsDto) {
    return this.crm.listViewings(req.user?.userId ?? req.user?.sub, dto);
  }
  @Post("viewings")
  @UseGuards(JwtAuthGuard)
  createViewing(@Req() req: any, @Body() dto: CreateAgencyViewingDto) {
    return this.crm.createViewing(req.user?.userId ?? req.user?.sub, dto);
  }
  @Patch("viewings/:id")
  @UseGuards(JwtAuthGuard)
  updateViewing(
    @Req() req: any,
    @Param("id") id: string,
    @Body() dto: UpdateAgencyViewingDto,
  ) {
    return this.crm.updateViewing(req.user?.userId ?? req.user?.sub, id, dto);
  }

  @Get("tasks")
  @UseGuards(JwtAuthGuard)
  listTasks(@Req() req: any, @Query() dto: ListOperationsDto) {
    return this.crm.listTasks(req.user?.userId ?? req.user?.sub, dto);
  }
  @Post("tasks")
  @UseGuards(JwtAuthGuard)
  createTask(@Req() req: any, @Body() dto: CreateAgencyTaskDto) {
    return this.crm.createTask(req.user?.userId ?? req.user?.sub, dto);
  }
  @Patch("tasks/:id")
  @UseGuards(JwtAuthGuard)
  updateTask(
    @Req() req: any,
    @Param("id") id: string,
    @Body() dto: UpdateAgencyTaskDto,
  ) {
    return this.crm.updateTask(req.user?.userId ?? req.user?.sub, id, dto);
  }

  @Get("commissions")
  @UseGuards(JwtAuthGuard)
  listCommissions(@Req() req: any, @Query() dto: ListOperationsDto) {
    return this.crm.listCommissions(req.user?.userId ?? req.user?.sub, dto);
  }
  @Post("deals/:dealId/commission")
  @UseGuards(JwtAuthGuard)
  upsertCommission(
    @Req() req: any,
    @Param("dealId") dealId: string,
    @Body() dto: UpsertCommissionDto,
  ) {
    return this.crm.upsertCommission(
      req.user?.userId ?? req.user?.sub,
      dealId,
      dto,
    );
  }
  @Post("commissions/:id/payments")
  @UseGuards(JwtAuthGuard)
  addCommissionPayment(
    @Req() req: any,
    @Param("id") id: string,
    @Body() dto: CreateCommissionPaymentDto,
  ) {
    return this.crm.addCommissionPayment(
      req.user?.userId ?? req.user?.sub,
      id,
      dto,
    );
  }

  @Get("attendance")
  @UseGuards(JwtAuthGuard)
  listAttendance(@Req() req: any, @Query() dto: ListOperationsDto) {
    return this.crm.listAttendance(req.user?.userId ?? req.user?.sub, dto);
  }
  @Post("attendance")
  @UseGuards(JwtAuthGuard)
  upsertAttendance(@Req() req: any, @Body() dto: CreateAttendanceDto) {
    return this.crm.upsertAttendance(req.user?.userId ?? req.user?.sub, dto);
  }
}
