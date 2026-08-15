import { InternalRole, UserStatus } from "@prisma/client";
import {
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsString,
  Matches,
  MinLength,
} from "class-validator";

export class CreateInternalInvitationDto {
  @IsEmail()
  email!: string;

  @IsEnum(InternalRole)
  role!: InternalRole;
}

export class AcceptInternalInvitationDto {
  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  firstName!: string;

  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  lastName!: string;

  @IsString()
  @MinLength(8)
  @Matches(/^(?=.*[A-Z])(?=.*\d).*$/, {
    message: "Password must contain at least one uppercase letter and one number",
  })
  password!: string;
}

export class UpdateInternalRoleDto {
  @IsEnum(InternalRole)
  role!: InternalRole;
}

export class UpdateInternalStatusDto {
  @IsEnum(UserStatus)
  status!: UserStatus;
}
