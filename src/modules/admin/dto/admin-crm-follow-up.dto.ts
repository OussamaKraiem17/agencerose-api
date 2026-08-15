import { Type } from "class-transformer";
import {
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  Min,
} from "class-validator";
import {
  InternalCrmFollowUpStatus,
  InternalCrmFollowUpType,
} from "@prisma/client";

export class AdminCrmFollowUpQueryDto {
  @IsOptional()
  @IsString()
  q?: string;

  @IsOptional()
  @IsUUID()
  assigneeId?: string;

  @IsOptional()
  @IsEnum(InternalCrmFollowUpStatus)
  status?: InternalCrmFollowUpStatus;

  @IsOptional()
  @IsEnum(InternalCrmFollowUpType)
  type?: InternalCrmFollowUpType;

  @Type(() => Number)
  @IsOptional()
  @IsInt()
  @Min(1)
  page = 1;

  @Type(() => Number)
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 25;
}

export class CreateAdminCrmFollowUpDto {
  @IsUUID()
  assigneeId!: string;

  @IsUUID()
  clientId!: string;

  @IsOptional()
  @IsUUID()
  propertyId?: string | null;

  @IsEnum(InternalCrmFollowUpType)
  type!: InternalCrmFollowUpType;

  @IsString()
  @Length(2, 2000)
  reason!: string;

  @IsDateString()
  dueAt!: string;
}
