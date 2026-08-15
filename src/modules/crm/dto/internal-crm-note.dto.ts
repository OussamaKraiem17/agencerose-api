import { PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { InternalCrmNoteResult, InternalCrmNoteType } from '@prisma/client';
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

export class CreateInternalCrmNoteDto {
  @IsUUID()
  clientId!: string;

  @IsOptional()
  @IsUUID()
  propertyId?: string | null;

  @IsEnum(InternalCrmNoteType)
  type!: InternalCrmNoteType;

  @IsOptional()
  @IsEnum(InternalCrmNoteResult)
  result?: InternalCrmNoteResult | null;

  @IsString()
  @Length(2, 4000)
  summary!: string;

  @IsOptional()
  @IsString()
  @Length(0, 2000)
  nextAction?: string | null;

  @IsOptional()
  @IsString()
  @Length(0, 2000)
  importantReminder?: string | null;

  @IsOptional()
  @IsDateString()
  followUpAt?: string | null;

  @IsOptional()
  @IsString()
  @Length(0, 120)
  updatedStatus?: string | null;

  @IsOptional()
  @IsDateString()
  occurredAt?: string;
}

export class UpdateInternalCrmNoteDto extends PartialType(CreateInternalCrmNoteDto) {}

export class ListInternalCrmNotesDto {
  @IsOptional()
  @IsUUID()
  clientId?: string;

  @IsOptional()
  @IsUUID()
  propertyId?: string;

  @IsOptional()
  @IsEnum(InternalCrmNoteType)
  type?: InternalCrmNoteType;

  @IsOptional()
  @IsEnum(InternalCrmNoteResult)
  result?: InternalCrmNoteResult;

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
  limit = 50;
}

