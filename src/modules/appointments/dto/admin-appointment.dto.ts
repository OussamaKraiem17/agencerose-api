import { AppointmentStatus } from "@prisma/client";
import {
  IsDateString,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  Length,
} from "class-validator";

export class ListAdminAppointmentsDto {
  @IsOptional()
  @IsEnum(AppointmentStatus)
  status?: AppointmentStatus;
}

export class UpdateAdminAppointmentDto {
  @IsEnum(AppointmentStatus)
  status!: AppointmentStatus;

  @IsOptional()
  @IsDateString()
  confirmedSlot?: string;

  @IsOptional()
  @IsUUID()
  assignedInternalUserId?: string | null;

  @IsOptional()
  @IsString()
  @Length(1, 1000)
  notes?: string;
}
