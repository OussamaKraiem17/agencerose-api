import { IsEmail, IsNotEmpty, Matches } from "class-validator";

export class VerifyEmailDto {
  @IsEmail({}, { message: "Email is invalid" })
  email: string;

  @IsNotEmpty({ message: "Verification code is required" })
  @Matches(/^\d{6}$/, { message: "Verification code must contain 6 digits" })
  code: string;
}
