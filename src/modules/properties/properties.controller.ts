import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { Audit } from "../../common/decorators/audit.decorator";
import { ForbiddenRoles, Roles } from "../../common/decorators/roles.decorator";
import { RolesGuard } from "../../common/guards/roles.guard";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { OptionalJwtAuthGuard } from "../auth/guards/optional-jwt-auth.guard";
import { PropertiesService } from "./properties.service";
import { ChangeStatusDto } from "./dto/change-status.dto";
import { CreatePropertyDto } from "./dto/create-property.dto";
import {
  SearchPropertyDto,
  SearchPublicPropertyDto,
} from "./dto/search-property.dto";
import { UpdatePropertyDto } from "./dto/update-property.dto";
import { PropertySubmissionAuthorizationDto } from "./dto/property-submission-authorization.dto";

@ApiTags("properties")
@Controller("properties")
export class PropertiesController {
  constructor(private readonly propertiesService: PropertiesService) {}

  @Get()
  @ApiOperation({ summary: "Search public properties" })
  searchPublic(@Query() dto: SearchPublicPropertyDto) {
    return this.propertiesService.searchPublic(dto);
  }

  @Get("internal/search")
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("AGENT", "ADMIN")
  @ApiOperation({ summary: "Search properties internally" })
  searchInternal(@Req() req: any, @Query() dto: SearchPropertyDto) {
    const requesterRoles = req.user?.roles ?? [];
    return this.propertiesService.searchInternal(dto, requesterRoles);
  }

  @Get("me/drafts")
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: "Get property drafts owned or managed by the current user",
  })
  findMyDrafts(@Req() req: any) {
    const userId = req.user?.userId ?? req.user?.sub;
    return this.propertiesService.findDraftsForUser(userId);
  }

  @Get("me/listings")
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: "Get all properties owned or managed by the current user",
  })
  findMyListings(@Req() req: any) {
    const userId = req.user?.userId ?? req.user?.sub;
    return this.propertiesService.findListingsForUser(userId);
  }

  @Get(":id/submission-authorization")
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: "Get the current user's property marketing authorization" })
  getSubmissionAuthorization(@Req() req: any, @Param("id") propertyId: string) {
    const userId = req.user?.userId ?? req.user?.sub;
    return this.propertiesService.getSubmissionAuthorization(propertyId, userId);
  }

  @Put(":id/submission-authorization")
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: "Record the property marketing authorization" })
  saveSubmissionAuthorization(
    @Req() req: any,
    @Param("id") propertyId: string,
    @Body() dto: PropertySubmissionAuthorizationDto,
  ) {
    const userId = req.user?.userId ?? req.user?.sub;
    return this.propertiesService.saveSubmissionAuthorization(propertyId, userId, dto);
  }

  @Get(":id")
  @UseGuards(OptionalJwtAuthGuard)
  @ApiOperation({ summary: "Get a property by id, public if published" })
  findOne(
    @Req() req: any,
    @Param("id") id: string,
    @Query("language") language?: "fr" | "en",
  ) {
    const userId = req.user?.userId ?? req.user?.sub;
    const isInternal = ["ADMIN", "SUPER_ADMIN", "MODERATOR"].includes(
      req.user?.internalRole,
    );
    return this.propertiesService.findAccessibleById(
      id,
      userId,
      isInternal,
      language,
    );
  }

  @Post()
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("CLIENT", "OWNER", "AGENT")
  @ForbiddenRoles("MANAGER", "MODERATOR", "FINANCE", "ADMIN", "SUPER_ADMIN")
  @ApiOperation({ summary: "Create a new property draft" })
  create(@Req() req: any, @Body() dto: CreatePropertyDto) {
    const userId = req.user?.userId ?? req.user?.sub;
    return this.propertiesService.create(userId, dto);
  }

  @Patch(":id")
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: "Update a property owned or managed by the current user",
  })
  update(
    @Req() req: any,
    @Param("id") propertyId: string,
    @Body() dto: UpdatePropertyDto,
  ) {
    const userId = req.user?.userId ?? req.user?.sub;
    return this.propertiesService.update(propertyId, userId, dto);
  }

  @Post(":id/submit-verification")
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @ForbiddenRoles("MANAGER", "MODERATOR", "FINANCE", "ADMIN", "SUPER_ADMIN")
  @ApiOperation({ summary: "Submit an owned property draft for verification" })
  submitForVerification(@Req() req: any, @Param("id") propertyId: string) {
    const userId = req.user?.userId ?? req.user?.sub;
    return this.propertiesService.submitForVerification(propertyId, userId);
  }

  @Post(":id/geocode")
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: "Manually trigger a geocoding refresh for the property address",
  })
  async geocodeProperty(@Req() req: any, @Param("id") propertyId: string) {
    const userId = req.user?.userId ?? req.user?.sub;
    const requesterRoles = req.user?.roles ?? [];
    const internalRole = req.user?.internalRole;
    return this.propertiesService.geocodeProperty(
      propertyId,
      userId,
      [...requesterRoles, internalRole].filter(Boolean),
    );
  }

  @Post(":id/status")
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("AGENT", "ADMIN", "MODERATOR")
  @Audit("Property")
  @ApiOperation({ summary: "Change the status of a property" })
  changeStatus(
    @Req() req: any,
    @Param("id") propertyId: string,
    @Body() dto: ChangeStatusDto,
  ) {
    const actorId = req.user?.userId ?? req.user?.sub;
    return this.propertiesService.changeStatus(propertyId, actorId, dto);
  }

  @Post(":id/withdraw")
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: "Withdraw a property and archive it" })
  withdraw(
    @Req() req: any,
    @Param("id") propertyId: string,
    @Body("reason") reason: string,
  ) {
    const ownerId = req.user?.userId ?? req.user?.sub;
    return this.propertiesService.withdraw(propertyId, ownerId, reason);
  }
}
