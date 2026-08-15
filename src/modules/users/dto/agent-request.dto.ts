import { IsArray, IsOptional, IsString } from 'class-validator';

export class AgentRequestDto {
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  specialties?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  languages?: string[];
}
