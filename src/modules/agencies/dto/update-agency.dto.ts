import { IsArray, IsEmail, IsOptional, IsString, IsUrl, Length } from "class-validator";

export class UpdateAgencyDto {
  @IsOptional()
  @IsString()
  @Length(2, 160)
  name?: string;

  @IsOptional()
  @IsString()
  @Length(2, 40)
  rccm?: string;

  @IsOptional()
  @IsString()
  @Length(2, 300)
  address?: string;

  @IsOptional()
  @IsString()
  @Length(10, 5000)
  description?: string;

  @IsOptional()
  @IsUrl({ require_protocol: true })
  logoUrl?: string | null;

  @IsOptional()
  @IsString()
  @Length(3, 40)
  publicPhone?: string | null;

  @IsOptional()
  @IsEmail()
  publicEmail?: string | null;

  @IsOptional()
  @IsUrl({ require_protocol: true })
  websiteUrl?: string | null;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  zones?: string[];
}
