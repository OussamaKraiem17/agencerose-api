import { IsOptional, IsString, IsUUID, Length } from "class-validator";

export class CreateConversationDto {
  @IsUUID()
  participantId!: string;

  @IsOptional()
  @IsUUID()
  propertyId?: string;

  @IsString()
  @Length(1, 5000)
  message!: string;
}
