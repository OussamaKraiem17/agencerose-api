import { IsEnum, IsOptional, IsString } from 'class-validator';

export enum DiscoveryLocationLevel {
  PROVINCE = 'province',
  CITY = 'city',
  COMMUNE = 'commune',
  NEIGHBORHOOD = 'neighborhood',
}

export class DiscoveryLocationsDto {
  @IsEnum(DiscoveryLocationLevel)
  level: DiscoveryLocationLevel;

  @IsOptional()
  @IsString()
  parent?: string;
}
