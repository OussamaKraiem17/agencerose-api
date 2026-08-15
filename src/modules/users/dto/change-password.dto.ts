import { IsString, Length, MinLength } from "class-validator";

export class ChangePasswordDto {
  @IsString()
  @Length(8, 200)
  currentPassword!: string;

  @IsString()
  @MinLength(8)
  @Length(8, 200)
  newPassword!: string;
}
