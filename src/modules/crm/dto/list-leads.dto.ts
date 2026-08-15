import { IsEnum, IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { LeadSource, LeadStatus } from '@prisma/client';
import { Type } from 'class-transformer';

export class ListLeadsDto {
  @IsOptional()
  @IsEnum(LeadSource)
  source?: LeadSource;

  @IsOptional()
  @IsEnum(LeadStatus)
  status?: LeadStatus;

  @IsOptional()
  @IsUUID()
  agentId?: string;

  @Type(() => Number)
  @IsOptional()
  @IsInt()
  @Min(1)
  page = 1;

  @Type(() => Number)
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;
}
