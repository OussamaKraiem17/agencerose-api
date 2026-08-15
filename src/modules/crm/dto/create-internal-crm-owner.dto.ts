import { ArrayMinSize, IsArray, IsEmail, IsOptional, IsString, IsUUID, Matches, MinLength } from 'class-validator';

export class CreateInternalCrmOwnerDto {
  @IsString()
  @MinLength(2)
  firstName!: string;

  @IsString()
  @MinLength(2)
  lastName!: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\+?[0-9\s()-]{7,30}$/)
  phone?: string;

  @IsString()
  @MinLength(8)
  @Matches(/^(?=.*[A-Z])(?=.*\d).*$/)
  password!: string;

  @IsArray()
  @ArrayMinSize(1, { message: 'Select at least one property for this owner' })
  @IsUUID('4', { each: true })
  propertyIds!: string[];
}
