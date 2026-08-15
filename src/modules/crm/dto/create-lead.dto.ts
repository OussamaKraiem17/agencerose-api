import { IsEmail, IsEnum, IsInt, IsOptional, IsPhoneNumber, IsString, IsUUID, Max, Min } from 'class-validator';
import { LeadSource } from '@prisma/client';

export class CreateLeadDto {
  @IsOptional()
  @IsString()
  fullName?: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsPhoneNumber(undefined)
  phone?: string;

  @IsEnum(LeadSource)
  source!: LeadSource;

  @IsOptional()
  @IsUUID()
  propertyId?: string;

  @IsOptional()
  @IsUUID()
  agentId?: string;

  @IsOptional()
  @IsUUID()
  contactId?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  score?: number;
}
