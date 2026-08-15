import { IsEmail, IsEnum, IsOptional, IsPhoneNumber, IsString, IsUUID, Length } from 'class-validator';
import { LeadSource } from '@prisma/client';

export class CreatePublicLeadDto {
  @IsOptional()
  @IsString()
  @Length(2, 160)
  fullName?: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsPhoneNumber(undefined)
  phone?: string;

  @IsEnum(LeadSource)
  source!: LeadSource;

  @IsUUID()
  propertyId!: string;

  @IsOptional()
  @IsString()
  @Length(1, 5000)
  message?: string;
}
