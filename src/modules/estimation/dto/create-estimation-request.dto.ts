import { Transform } from "class-transformer";
import { IsDefined, IsEmail, IsNotEmpty, IsPhoneNumber, IsString, Length } from "class-validator";

export class CreateEstimationRequestDto {
  @IsString()
  @IsNotEmpty()
  @Length(2, 160)
  fullName!: string;

  @IsEmail()
  email!: string;

  @IsPhoneNumber(undefined)
  phone!: string;

  @IsDefined()
  @Transform(({ value }) => value)
  details!: Record<string, unknown> | string;
}
