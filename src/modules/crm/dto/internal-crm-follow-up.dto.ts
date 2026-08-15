import { PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { InternalCrmFollowUpStatus, InternalCrmFollowUpType } from '@prisma/client';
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
} from 'class-validator';

export class CreateInternalCrmFollowUpDto {
  @IsUUID()
  clientId!: string;

  @IsOptional()
  @IsUUID()
  propertyId?: string | null;

  @IsEnum(InternalCrmFollowUpType)
  type!: InternalCrmFollowUpType;

  @IsOptional()
  @IsEnum(InternalCrmFollowUpStatus)
  status?: InternalCrmFollowUpStatus;

  @IsString()
  @Length(2, 2000)
  reason!: string;

  @IsOptional()
  @IsString()
  @Length(0, 2000)
  result?: string | null;

  @IsDateString()
  dueAt!: string;
}

export class UpdateInternalCrmFollowUpDto extends PartialType(CreateInternalCrmFollowUpDto) {}

export class ListInternalCrmFollowUpsDto {
  @IsOptional()
  @IsUUID()
  clientId?: string;

  @IsOptional()
  @IsEnum(InternalCrmFollowUpType)
  type?: InternalCrmFollowUpType;

  @IsOptional()
  @IsEnum(InternalCrmFollowUpStatus)
  status?: InternalCrmFollowUpStatus;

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
  limit = 100;
}

