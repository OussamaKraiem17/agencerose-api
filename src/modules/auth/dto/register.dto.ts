import {
  IsBoolean,
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MinLength,
  ValidateIf,
} from 'class-validator';

export class RegisterDto {
  @ValidateIf((o) => !o.phone)
  @IsNotEmpty({ message: 'Email is required when phone is not provided' })
  @IsEmail({}, { message: 'Email is invalid' })
  email?: string;

  @ValidateIf((o) => !o.email)
  @IsNotEmpty({ message: 'Phone is required when email is not provided' })
  @IsString({ message: 'Phone must be a string' })
  @Matches(/^\+?[0-9\s()-]{7,20}$/, { message: 'Phone number is invalid' })
  phone?: string;

  @IsNotEmpty({ message: 'First name is required' })
  @IsString({ message: 'First name must be a string' })
  @MinLength(2, { message: 'First name must be at least 2 characters long' })
  firstName: string;

  @IsNotEmpty({ message: 'Last name is required' })
  @IsString({ message: 'Last name must be a string' })
  @MinLength(2, { message: 'Last name must be at least 2 characters long' })
  lastName: string;

  @IsNotEmpty({ message: 'Password is required' })
  @IsString({ message: 'Password must be a string' })
  @MinLength(8, { message: 'Password must be at least 8 characters long' })
  @Matches(/^(?=.*[A-Z])(?=.*\d).*$/, {
    message: 'Password must contain at least one uppercase letter and one number',
  })
  password: string;

  @IsOptional()
  @IsBoolean({ message: 'consentMarketing must be a boolean' })
  consentMarketing?: boolean;

  @IsOptional()
  @IsBoolean({ message: 'consentWhatsapp must be a boolean' })
  consentWhatsapp?: boolean;
}
