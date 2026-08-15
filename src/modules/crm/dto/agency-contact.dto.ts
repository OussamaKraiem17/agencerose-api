import { Type } from "class-transformer";
import {
  IsEmail,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsNumber,
  IsString,
  Length,
  Max,
  Min,
} from "class-validator";
import { AgencyContactType, Currency } from "@prisma/client";

export class CreateAgencyContactDto {
  @IsEnum(AgencyContactType)
  type!: AgencyContactType;

  @IsString()
  @Length(2, 160)
  fullName!: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsString()
  @Length(7, 30)
  phone?: string;

  @IsOptional()
  @IsString()
  @Length(0, 2000)
  notes?: string;

  @IsOptional() @IsString() company?: string;
  @IsOptional() @IsString() role?: string;
  @IsOptional() @IsString() nationality?: string;
  @IsOptional() @IsString() language?: string;
  @IsOptional() @IsNumber() @Min(0) budgetMin?: number;
  @IsOptional() @IsNumber() @Min(0) budgetMax?: number;
  @IsOptional() @IsEnum(Currency) currency?: Currency;
  @IsOptional() @IsString() interest?: string;
  @IsOptional() @IsArray() @IsString({ each: true }) preferredCommunes?: string[];
  @IsOptional() @IsString() relationshipStrength?: string;
  @IsOptional() @IsString() privateNotes?: string;
  @IsOptional() @IsString() externalId?: string;
  @IsOptional() @IsDateString() birthday?: string;
  @IsOptional() @IsString() whatsapp?: string;
  @IsOptional() @IsString() clientType?: string;
  @IsOptional() @IsInt() @Min(0) familySize?: number;
  @IsOptional() @IsString() importantThings?: string;
  @IsOptional() @IsString() requirementTransactionType?: string;
  @IsOptional() @IsString() propertyTypeNeeded?: string;
  @IsOptional() @IsString() urgency?: string;
  @IsOptional() @IsString() preferredLocation?: string;
  @IsOptional() @IsString() bedroomsNeeded?: string;
  @IsOptional() @IsString() bathroomsNeeded?: string;
  @IsOptional() @IsString() furnishedPreference?: string;
  @IsOptional() @IsString() generatorPreference?: string;
  @IsOptional() @IsString() parkingPreference?: string;
  @IsOptional() @IsString() otherRequirements?: string;
  @IsOptional() @IsString() leadSource?: string;
  @IsOptional() @IsString() priority?: string;
  @IsOptional() @IsString() salesStage?: string;
  @IsOptional() @IsBoolean() decisionMaker?: boolean;
  @IsOptional() @IsDateString() nextFollowUpAt?: string;
  @IsOptional() @IsString() preferredContact?: string;
}

export class UpdateAgencyContactDto {
  @IsOptional()
  @IsEnum(AgencyContactType)
  type?: AgencyContactType;

  @IsOptional()
  @IsString()
  @Length(2, 160)
  fullName?: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsString()
  @Length(7, 30)
  phone?: string;

  @IsOptional()
  @IsString()
  @Length(0, 2000)
  notes?: string;

  @IsOptional() @IsString() company?: string;
  @IsOptional() @IsString() role?: string;
  @IsOptional() @IsString() nationality?: string;
  @IsOptional() @IsString() language?: string;
  @IsOptional() @IsNumber() @Min(0) budgetMin?: number;
  @IsOptional() @IsNumber() @Min(0) budgetMax?: number;
  @IsOptional() @IsEnum(Currency) currency?: Currency;
  @IsOptional() @IsString() interest?: string;
  @IsOptional() @IsArray() @IsString({ each: true }) preferredCommunes?: string[];
  @IsOptional() @IsString() relationshipStrength?: string;
  @IsOptional() @IsString() privateNotes?: string;
  @IsOptional() @IsString() externalId?: string;
  @IsOptional() @IsDateString() birthday?: string;
  @IsOptional() @IsString() whatsapp?: string;
  @IsOptional() @IsString() clientType?: string;
  @IsOptional() @IsInt() @Min(0) familySize?: number;
  @IsOptional() @IsString() importantThings?: string;
  @IsOptional() @IsString() requirementTransactionType?: string;
  @IsOptional() @IsString() propertyTypeNeeded?: string;
  @IsOptional() @IsString() urgency?: string;
  @IsOptional() @IsString() preferredLocation?: string;
  @IsOptional() @IsString() bedroomsNeeded?: string;
  @IsOptional() @IsString() bathroomsNeeded?: string;
  @IsOptional() @IsString() furnishedPreference?: string;
  @IsOptional() @IsString() generatorPreference?: string;
  @IsOptional() @IsString() parkingPreference?: string;
  @IsOptional() @IsString() otherRequirements?: string;
  @IsOptional() @IsString() leadSource?: string;
  @IsOptional() @IsString() priority?: string;
  @IsOptional() @IsString() salesStage?: string;
  @IsOptional() @IsBoolean() decisionMaker?: boolean;
  @IsOptional() @IsDateString() nextFollowUpAt?: string;
  @IsOptional() @IsString() preferredContact?: string;
}

export class ListAgencyContactsDto {
  @IsOptional()
  @IsEnum(AgencyContactType)
  type?: AgencyContactType;

  @IsOptional()
  @IsString()
  query?: string;

  @Type(() => Number)
  @IsOptional()
  @IsInt()
  @Min(1)
  page = 1;

  @Type(() => Number)
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 50;
}
