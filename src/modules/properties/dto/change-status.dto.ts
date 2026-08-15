import { IsEnum, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { PropertyStatus } from '@prisma/client';

export class ChangeStatusDto {
  @IsEnum(PropertyStatus)
  status!: PropertyStatus;

  @IsOptional()
  @IsString()
  reason?: string;
}
