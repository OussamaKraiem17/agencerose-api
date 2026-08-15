import { IsBoolean, IsOptional } from "class-validator";

export class UpdatePreferencesDto {
  @IsOptional() @IsBoolean() emailEnabled?: boolean;
  @IsOptional() @IsBoolean() smsEnabled?: boolean;
  @IsOptional() @IsBoolean() whatsappEnabled?: boolean;
  @IsOptional() @IsBoolean() newMessageEnabled?: boolean;
  @IsOptional() @IsBoolean() listingStatusEnabled?: boolean;
  @IsOptional() @IsBoolean() appointmentReminderEnabled?: boolean;
}
