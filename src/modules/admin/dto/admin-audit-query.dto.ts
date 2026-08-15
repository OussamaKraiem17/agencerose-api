import { Type } from "class-transformer";
import { IsIn, IsInt, IsOptional, IsString, Max, Min } from "class-validator";

export class AdminAuditQueryDto {
  @IsOptional()
  @IsString()
  q?: string;

  @IsOptional()
  @IsIn(["ALL", "CRM"])
  scope: "ALL" | "CRM" = "ALL";

  @IsOptional()
  @IsIn(["ALL", "CLIENT", "NOTE", "FOLLOW_UP", "PROPERTY", "OWNER"])
  category: "ALL" | "CLIENT" | "NOTE" | "FOLLOW_UP" | "PROPERTY" | "OWNER" =
    "ALL";

  @IsOptional()
  @IsIn(["ALL", "TODAY", "7D", "30D"])
  period: "ALL" | "TODAY" | "7D" | "30D" = "ALL";

  @Type(() => Number)
  @IsOptional()
  @IsInt()
  @Min(1)
  page = 1;

  @Type(() => Number)
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(200)
  limit = 50;
}
