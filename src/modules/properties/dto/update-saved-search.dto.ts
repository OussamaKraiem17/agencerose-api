import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsEnum, IsOptional } from 'class-validator';
import { AlertFrequency } from '@prisma/client';

export class UpdateSavedSearchDto {
  @ApiPropertyOptional({ enum: AlertFrequency })
  @IsOptional()
  @IsEnum(AlertFrequency, { message: 'Frequency must be a valid AlertFrequency' })
  frequency?: AlertFrequency;

  @ApiPropertyOptional({ description: 'Whether the saved search is active' })
  @IsOptional()
  @IsBoolean({ message: 'isActive must be a boolean' })
  isActive?: boolean;
}
