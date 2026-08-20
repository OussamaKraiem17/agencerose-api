import { IsEmail } from "class-validator";

export class ResendVerificationDto {
  @IsEmail({}, { message: "Email is invalid" })
  email: string;
}
