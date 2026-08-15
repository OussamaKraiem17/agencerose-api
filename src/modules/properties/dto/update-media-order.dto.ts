import { ApiProperty } from '@nestjs/swagger';
import { IsArray, ArrayNotEmpty, IsString } from 'class-validator';

export class UpdateMediaOrderDto {
  @ApiProperty({ type: [String], description: 'List of media IDs in the new order' })
  @IsArray()
  @ArrayNotEmpty()
  @IsString({ each: true })
  mediaIds: string[];
}
