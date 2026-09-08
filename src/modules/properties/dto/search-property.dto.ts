import { Transform, Type } from "class-transformer";
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  Min,
} from "class-validator";
import { PropertyStatus, PropertyType, TransactionType } from "@prisma/client";

export class SearchPublicPropertyDto {
  @IsOptional()
  @IsEnum(PropertyType)
  type?: PropertyType;

  @Transform(({ value }) =>
    Array.isArray(value) ? value : value == null ? undefined : [value],
  )
  @IsOptional()
  @IsArray()
  @IsEnum(PropertyType, { each: true })
  types?: PropertyType[];

  @IsOptional()
  @IsEnum(TransactionType)
  transactionType?: TransactionType;

  @Transform(({ value }) =>
    Array.isArray(value) ? value : value == null ? undefined : [value],
  )
  @IsOptional()
  @IsArray()
  @IsEnum(TransactionType, { each: true })
  transactionTypes?: TransactionType[];

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  query?: string;

  @IsOptional()
  @IsString()
  city?: string;

  @IsOptional()
  @IsString()
  commune?: string;

  @IsOptional()
  @IsString()
  province?: string;

  @Type(() => Number)
  @IsOptional()
  @IsInt()
  @Min(1)
  page?: number = 1;

  @Type(() => Number)
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;

  @Type(() => Number)
  @IsOptional()
  @IsInt()
  @Min(0)
  minPrice?: number;

  @Type(() => Number)
  @IsOptional()
  @IsInt()
  @Min(0)
  maxPrice?: number;

  @Type(() => Number)
  @IsOptional()
  @IsInt()
  @Min(0)
  minSurfaceArea?: number;

  @Type(() => Number)
  @IsOptional()
  @IsInt()
  @Min(0)
  maxSurfaceArea?: number;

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

  @Transform(({ value }) =>
    Array.isArray(value) ? value : value == null ? undefined : [value],
  )
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  amenities?: string[];

  @Transform(({ value }) => {
    if (value === "true") return true;
    if (value === "false") return false;
    return value;
  })
  @IsOptional()
  @IsBoolean()
  isVerified?: boolean;

  @Type(() => Number)
  @IsOptional()
  @Min(-90)
  @Max(90)
  latitude?: number;

  @Type(() => Number)
  @IsOptional()
  @Min(-180)
  @Max(180)
  longitude?: number;

  @Type(() => Number)
  @IsOptional()
  @Min(0)
  radiusKm?: number;

  @Type(() => Number)
  @IsOptional()
  @Min(-90)
  @Max(90)
  boundsNorth?: number;

  @Type(() => Number)
  @IsOptional()
  @Min(-90)
  @Max(90)
  boundsSouth?: number;

  @Type(() => Number)
  @IsOptional()
  @Min(-180)
  @Max(180)
  boundsEast?: number;

  @Type(() => Number)
  @IsOptional()
  @Min(-180)
  @Max(180)
  boundsWest?: number;

  @IsOptional()
  @IsIn(["price", "createdAt", "surfaceArea"])
  sortBy?: "price" | "createdAt" | "surfaceArea";

  @IsOptional()
  @IsIn(["asc", "desc"])
  sortOrder?: "asc" | "desc";

  @IsOptional()
  @IsIn(["fr", "en"])
  language?: "fr" | "en" = "fr";
}

export class SearchPropertyDto extends SearchPublicPropertyDto {
  @IsOptional()
  @IsEnum(PropertyStatus)
  status?: PropertyStatus;
}
