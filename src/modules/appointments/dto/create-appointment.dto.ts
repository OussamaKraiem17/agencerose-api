import {
  IsDateString,
  IsOptional,
  IsString,
  IsUUID,
  Length,
} from "class-validator";

export class CreateAppointmentDto {
  @IsUUID()
  propertyId!: string;

  @IsDateString()
  requestedSlot!: string;

  @IsOptional()
  @IsString()
  @Length(1, 1000)
  notes?: string;
}
