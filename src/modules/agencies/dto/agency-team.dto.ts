import { Transform, Type } from "class-transformer";
import {
  IsBoolean,
  IsEmail,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
} from "class-validator";
import {
  AgencyMemberRole,
  AgencyMemberStatus,
  PropertyStatus,
} from "@prisma/client";

export class CreateAgencyInvitationDto {
  @IsEmail()
  email!: string;

  @IsEnum(AgencyMemberRole)
  role!: AgencyMemberRole;
}

export class UpdateAgencyMemberRoleDto {
  @IsEnum(AgencyMemberRole)
  role!: AgencyMemberRole;
}

export class UpdateAgencyMemberStatusDto {
  @IsEnum(AgencyMemberStatus)
  status!: AgencyMemberStatus;
}

export class AgencyDashboardQueryDto {
  @IsOptional()
  @IsString()
  period?: string = "30d";
}

export class AgencyPropertiesQueryDto {
  @IsOptional()
  @IsEnum(PropertyStatus)
  status?: PropertyStatus;

  @IsOptional()
  @IsString()
  agentId?: string;

  @Type(() => Number)
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  minQualityScore?: number;

  @Type(() => Number)
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  maxQualityScore?: number;

  @Transform(({ value }) => {
    if (value === "true") return true;
    if (value === "false") return false;
    return value;
  })
  @IsOptional()
  @IsBoolean()
  duplicate?: boolean;

  @Type(() => Number)
  @IsOptional()
  @IsInt()
  @Min(1)
  page?: number = 1;

  @Type(() => Number)
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;
}

export class SchedulePublicationDto {
  @IsString()
  publishAt!: string;
}

export class ArchivePropertyDto {
  @IsOptional()
  @IsString()
  reason?: string;
}

