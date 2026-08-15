import {
  IsNotEmpty,
  IsString,
  Matches,
  ValidateIf,
} from 'class-validator';

export class LoginDto {
  @ValidateIf((o) => !o.phone)
  @IsNotEmpty({ message: 'Email is required when phone is not provided' })
  @IsString({ message: 'Email must be a string' })
  @Matches(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, {
    message: 'Email is invalid',
  })
  email?: string;

  @ValidateIf((o) => !o.email)
  @IsNotEmpty({ message: 'Phone is required when email is not provided' })
  @IsString({ message: 'Phone must be a string' })
  @Matches(/^\+?[0-9\s()-]{7,20}$/, { message: 'Phone number is invalid' })
  phone?: string;

  @IsNotEmpty({ message: 'Password is required' })
  @IsString({ message: 'Password must be a string' })
  password: string;
}
