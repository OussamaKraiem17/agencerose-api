import {
  IsBoolean,
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  MinLength,
} from "class-validator";

export class CommissionnaireRequestDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  organizationName?: string;

  @IsNotEmpty()
  @IsString()
  @MinLength(6)
  phone: string;

  @IsNotEmpty()
  @IsEmail()
  email: string;

  @IsNotEmpty()
  @IsString()
  @MinLength(2)
  city: string;

  @IsNotEmpty()
  @IsString()
  @MinLength(2)
  zones: string;

  @IsNotEmpty()
  @IsString()
  @MinLength(10)
  experience: string;

  @IsOptional()
  @IsString()
  @IsUrl({ require_protocol: true })
  website?: string;

  @IsNotEmpty()
  @IsString()
  @MinLength(20)
  motivation: string;

  @IsBoolean()
  termsAccepted: boolean;
}
