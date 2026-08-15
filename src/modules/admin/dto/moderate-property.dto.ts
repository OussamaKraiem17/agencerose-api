import { IsIn, IsOptional, IsString } from "class-validator";
import { PropertyStatus } from "@prisma/client";

export class ModeratePropertyDto {
  @IsIn([
    PropertyStatus.PUBLISHED,
    PropertyStatus.CORRECTION_REQUESTED,
    PropertyStatus.REJECTED,
  ])
  status!:
    | typeof PropertyStatus.PUBLISHED
    | typeof PropertyStatus.CORRECTION_REQUESTED
    | typeof PropertyStatus.REJECTED;

  @IsOptional()
  @IsString()
  reason?: string;
}
