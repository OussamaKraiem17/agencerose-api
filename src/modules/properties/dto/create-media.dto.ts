import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsUrl } from 'class-validator';

const MEDIA_TYPES = ['PHOTO', 'VIDEO', 'PLAN', 'VIRTUAL_TOUR'] as const;

export class CreateMediaDto {
  @ApiProperty({ enum: MEDIA_TYPES })
  @IsEnum(MEDIA_TYPES, { message: 'Media type must be one of PHOTO, VIDEO, PLAN or VIRTUAL_TOUR' })
  type: typeof MEDIA_TYPES[number];

  @ApiPropertyOptional({ description: 'Optional remote URL if no file is uploaded' })
  @IsOptional()
  @IsUrl({}, { message: 'URL must be valid' })
  url?: string;
}
