import { IsEmail, IsOptional, IsString, Matches, MinLength } from 'class-validator';

export class CreateAdminAgencyDto {
  @IsString() @MinLength(2) agencyName!: string;
  @IsString() @MinLength(2) firstName!: string;
  @IsString() @MinLength(2) lastName!: string;
  @IsOptional() @IsEmail() email?: string;
  @IsOptional() @IsString() @Matches(/^\+?[0-9\s()-]{7,30}$/) phone?: string;
  @IsString() @MinLength(8) @Matches(/^(?=.*[A-Z])(?=.*\d).*$/) password!: string;
  @IsOptional() @IsString() rccm?: string;
  @IsOptional() @IsString() address?: string;
  @IsOptional() @IsString() publicPhone?: string;
  @IsOptional() @IsEmail() publicEmail?: string;
}
