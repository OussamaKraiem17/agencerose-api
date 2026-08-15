import { Type } from "class-transformer";
import { IsNumber, IsOptional, IsString, IsUrl, Length, Max, Min } from "class-validator";

export class CreateAgencyLocationDto {
  @IsString()
  @Length(2, 120)
  label!: string;

  @IsString()
  @Length(5, 500)
  address!: string;

  @IsOptional()
  @IsString()
  @Length(3, 40)
  phone?: string;

  @Type(() => Number)
  @IsOptional()
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude?: number;

  @Type(() => Number)
  @IsOptional()
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude?: number;
}

export class UpdateAgencyLocationDto extends CreateAgencyLocationDto {}

export class UpdateAgencyLogoDto {
  @IsUrl({ require_protocol: true })
  logoUrl!: string;
}
