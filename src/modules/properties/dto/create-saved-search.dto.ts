import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, IsNotEmptyObject, IsObject, IsOptional } from 'class-validator';
import { AlertFrequency } from '@prisma/client';

export class CreateSavedSearchDto {
  @ApiProperty({ type: Object, description: 'Search criteria for saved search' })
  @IsNotEmptyObject({ nullable: false }, { message: 'Criteria must be a non-empty object' })
  @IsObject({ message: 'Criteria must be a JSON object' })
  criteria: Record<string, unknown>;

  @ApiProperty({ enum: AlertFrequency, default: AlertFrequency.DAILY })
  @IsEnum(AlertFrequency, { message: 'Frequency must be a valid AlertFrequency' })
  frequency: AlertFrequency;

  @ApiProperty({ required: false, default: true })
  @IsOptional()
  isActive?: boolean;
}
