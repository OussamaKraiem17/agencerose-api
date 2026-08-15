import { IsEnum, IsOptional } from "class-validator";
import { PropertyStatus } from "@prisma/client";

export class CrmModerationQueryDto {
  @IsOptional()
  @IsEnum(PropertyStatus)
  status?: PropertyStatus;
}
