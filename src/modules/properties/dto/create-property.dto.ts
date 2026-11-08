import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  Length,
  Max,
  Min,
} from "class-validator";
import { Type } from "class-transformer";
import {
  Currency,
  PropertyStatus,
  PropertyPriceType,
  PropertyType,
  TransactionType,
} from "@prisma/client";

export class CreatePropertyDto {
  @IsNotEmpty()
  @IsString()
  reference!: string;

  @IsNotEmpty()
  @IsString()
  title!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  buildingName?: string;

  @IsEnum(PropertyType)
  type!: PropertyType;

  @IsEnum(TransactionType)
  transactionType!: TransactionType;

  @IsEnum(PropertyStatus)
  @IsOptional()
  status?: PropertyStatus;

  @Type(() => Number)
  @IsNumber()
  @IsPositive()
  price!: number;

  @IsOptional()
  @IsEnum(PropertyPriceType)
  priceType?: PropertyPriceType;

  @Type(() => Number)
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  priceMin?: number | null;

  @Type(() => Number)
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  priceMax?: number | null;

  @IsEnum(Currency)
  @IsOptional()
  currency?: Currency;

  @IsOptional()
  @IsString()
  pricePeriod?: string;

  @IsOptional()
  @IsBoolean()
  negotiable?: boolean;

  @IsOptional()
  @IsBoolean()
  virtualTour?: boolean;

  @IsOptional()
  @IsBoolean()
  availableImmediately?: boolean;

  @IsOptional()
  @IsBoolean()
  hidePrice?: boolean;

  @IsOptional()
  @IsIn(["A", "B", "C", "D", "E", "F", "G"])
  energyClass?: string | null;

  @IsOptional()
  @IsIn(["A", "B", "C", "D", "E", "F", "G"])
  gesClass?: string | null;

  @Type(() => Number)
  @IsOptional()
  @IsNumber()
  @IsPositive()
  surfaceArea?: number;

  @Type(() => Number)
  @IsOptional()
  @IsNumber()
  @IsPositive()
  landArea?: number;

  @Type(() => Number)
  @IsOptional()
  @IsInt()
  @Min(0)
  bedrooms?: number;

  @Type(() => Number)
  @IsOptional()
  @IsInt()
  @Min(0)
  bathrooms?: number;

  @Type(() => Number)
  @IsOptional()
  @IsInt()
  @Min(1800)
  @Max(new Date().getFullYear())
  yearBuilt?: number;

  @IsOptional()
  @IsString()
  condition?: string;

  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  amenities?: string[];

  @IsOptional()
  @IsString()
  province?: string;

  @IsOptional()
  @IsString()
  city?: string;

  @IsOptional()
  @IsString()
  commune?: string;

  @IsOptional()
  @IsString()
  neighborhood?: string;

  @IsOptional()
  @IsString()
  avenue?: string;

  @IsOptional()
  @IsString()
  landmark?: string;

  @Type(() => Number)
  @IsOptional()
  @IsNumber()
  latitude?: number;

  @Type(() => Number)
  @IsOptional()
  @IsNumber()
  longitude?: number;

  @IsOptional()
  @IsBoolean()
  exactLocationConsent?: boolean;

  @IsOptional()
  @IsString()
  ownerId?: string;

  @IsOptional()
  @IsString()
  agencyId?: string;

  @IsOptional()
  @IsString()
  agentId?: string;

  @IsOptional()
  @IsString()
  lotId?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  qualityScore?: number;

  @IsOptional()
  @IsString()
  duplicateOfId?: string;

  @IsOptional()
  @IsDateString()
  publishedAt?: string;

  @IsOptional()
  @IsDateString()
  withdrawnAt?: string;

  @IsOptional()
  @IsString()
  withdrawalReason?: string;
}
