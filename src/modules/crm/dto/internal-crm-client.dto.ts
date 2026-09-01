import { Type } from "class-transformer";
import { Currency } from "@prisma/client";
import { PartialType } from "@nestjs/swagger";
import {
  IsBoolean,
  IsDateString,
  IsEmail,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Length,
  Max,
  Min,
} from "class-validator";

export class CreateInternalCrmClientDto {
  @IsString() @Length(2, 160) fullName!: string;
  @IsOptional() @IsEmail() email?: string;
  @IsOptional() @IsString() @Length(7, 30) phone?: string;
  @IsOptional() @IsString() @Length(7, 30) whatsapp?: string;
  @IsOptional() @IsDateString() birthday?: string;
  @IsOptional() @IsString() nationality?: string;
  @IsOptional() @IsString() company?: string;
  @IsOptional() @IsString() role?: string;
  @IsOptional() @IsString() clientType?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) familySize?: number;
  @IsOptional() @IsString() importantThings?: string;
  @IsOptional() @IsString() requirementTransactionType?: string;
  @IsOptional() @IsString() propertyTypeNeeded?: string;
  @IsOptional() @IsString() urgency?: string;
  @IsOptional() @IsString() preferredLocation?: string;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(-90) @Max(90) preferredLatitude?: number | null;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(-180) @Max(180) preferredLongitude?: number | null;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(1) @Max(100) preferredRadiusKm?: number | null;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) budgetMin?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) budgetMax?: number;
  @IsOptional() @IsEnum(Currency) currency?: Currency;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) bedroomsNeeded?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) bathroomsNeeded?: number;
  @IsOptional() @IsString() furnishedPreference?: string;
  @IsOptional() @IsString() generatorPreference?: string;
  @IsOptional() @IsString() parkingPreference?: string;
  @IsOptional() @IsString() leadSource?: string;
  @IsOptional() @IsString() priority?: string;
  @IsOptional() @IsString() salesStage?: string;
  @IsOptional() @IsBoolean() decisionMaker?: boolean;
  @IsOptional() @IsDateString() nextFollowUpAt?: string;
  @IsOptional() @IsString() preferredContact?: string;
  @IsOptional() @IsString() @Length(0, 4000) notes?: string;
}

export class ListInternalCrmClientsDto {
  @IsOptional() @IsString() query?: string;
  @Type(() => Number) @IsOptional() @IsInt() @Min(1) page = 1;
  @Type(() => Number) @IsOptional() @IsInt() @Min(1) @Max(100) limit = 100;
}

export class UpdateInternalCrmClientDto extends PartialType(CreateInternalCrmClientDto) {}
