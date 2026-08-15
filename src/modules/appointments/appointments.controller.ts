import {
  Body,
  Controller,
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
import { AppointmentsService } from "./appointments.service";
import { CreateAppointmentDto } from "./dto/create-appointment.dto";
import {
  ListAdminAppointmentsDto,
  UpdateAdminAppointmentDto,
} from "./dto/admin-appointment.dto";

@ApiTags("appointments")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller("appointments")
export class AppointmentsController {
  constructor(private readonly appointmentsService: AppointmentsService) {}

  @Get("me")
  @ApiOperation({ summary: "List appointments for the current client" })
  findMine(@Req() req: any) {
    return this.appointmentsService.findForClient(
      req.user?.userId ?? req.user?.sub,
    );
  }

  @Post()
  @ApiOperation({ summary: "Request a property visit" })
  create(@Req() req: any, @Body() dto: CreateAppointmentDto) {
    return this.appointmentsService.create(
      req.user?.userId ?? req.user?.sub,
      dto,
    );
  }

  @Get("admin/all")
  @Roles(InternalRole.ADMIN, InternalRole.SUPER_ADMIN)
  @ApiOperation({
    summary: "List all property visit requests for administration",
  })
  findAllForAdmin(@Query() query: ListAdminAppointmentsDto) {
    return this.appointmentsService.findAllForAdmin(query.status);
  }

  @Get("admin/assignees")
  @Roles(InternalRole.ADMIN, InternalRole.SUPER_ADMIN)
  @ApiOperation({ summary: "List active CRM members for visit assignment" })
  listAdminAssignees() {
    return this.appointmentsService.listAdminAssignees();
  }

  @Get("crm/mine")
  @Roles(InternalRole.MANAGER, InternalRole.MODERATOR, InternalRole.FINANCE)
  @ApiOperation({
    summary: "List visit requests assigned to the current CRM member",
  })
  findMineForCrm(@Req() req: any) {
    return this.appointmentsService.findForCrmMember(
      req.user?.userId ?? req.user?.sub,
    );
  }

  @Patch("crm/:id/confirm")
  @Roles(InternalRole.MANAGER, InternalRole.MODERATOR, InternalRole.FINANCE)
  @ApiOperation({ summary: "Confirm an assigned property visit" })
  confirmForCrm(@Req() req: any, @Param("id") appointmentId: string) {
    return this.appointmentsService.confirmForCrmMember(
      req.user?.userId ?? req.user?.sub,
      appointmentId,
    );
  }

  @Patch("admin/:id")
  @Roles(InternalRole.ADMIN, InternalRole.SUPER_ADMIN)
  @ApiOperation({
    summary: "Update a property visit request from administration",
  })
  updateForAdmin(
    @Param("id") appointmentId: string,
    @Body() dto: UpdateAdminAppointmentDto,
  ) {
    return this.appointmentsService.updateForAdmin(appointmentId, dto);
  }

  @Patch(":id/cancel")
  @ApiOperation({ summary: "Cancel one of the current client appointments" })
  cancel(@Req() req: any, @Param("id") appointmentId: string) {
    return this.appointmentsService.cancel(
      req.user?.userId ?? req.user?.sub,
      appointmentId,
    );
  }
}
