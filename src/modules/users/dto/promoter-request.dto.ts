import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  MinLength,
} from "class-validator";

export class PromoterRequestDto {
  @IsNotEmpty()
  @IsString()
  @MinLength(2)
  companyName: string;

  @IsNotEmpty()
  @IsString()
  @MinLength(2)
  legalRepresentative: string;

  @IsNotEmpty()
  @IsString()
  @MinLength(2)
  registrationNumber: string;

  @IsOptional()
  @IsString()
  taxNumber?: string;

  @IsNotEmpty()
  @IsString()
  @MinLength(6)
  phone: string;

  @IsNotEmpty()
  @IsEmail()
  email: string;

  @IsNotEmpty()
  @IsString()
  @MinLength(4)
  address: string;

  @IsNotEmpty()
  @IsString()
  @MinLength(2)
  city: string;

  @IsOptional()
  @IsString()
  @IsUrl({ require_protocol: true })
  website?: string;

  @IsNotEmpty()
  @IsString()
  @MinLength(20)
  activityDescription: string;
}
