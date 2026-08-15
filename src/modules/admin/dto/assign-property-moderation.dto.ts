import { IsOptional, IsUUID } from "class-validator";

export class AssignPropertyModerationDto {
  @IsOptional()
  @IsUUID()
  assigneeId?: string | null;
}
