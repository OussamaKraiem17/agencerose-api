import { IsOptional, IsString, IsUrl, Length } from "class-validator";

export class SendMessageDto {
  @IsString()
  @Length(1, 5000)
  content!: string;

  @IsOptional()
  @IsUrl({ require_protocol: true })
  attachmentUrl?: string;
}
