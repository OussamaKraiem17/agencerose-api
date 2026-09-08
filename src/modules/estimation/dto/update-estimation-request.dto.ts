import { IsEnum, IsOptional, IsString, IsUUID, Length } from "class-validator";
import { EstimationRequestStatus } from "@prisma/client";

export class UpdateEstimationRequestDto {
  @IsOptional()
  @IsEnum(EstimationRequestStatus)
  status?: EstimationRequestStatus;

  @IsOptional()
  @IsUUID()
  assignedToId?: string | null;

  @IsOptional()
  @IsString()
  @Length(0, 5000)
  adminNotes?: string | null;
}
