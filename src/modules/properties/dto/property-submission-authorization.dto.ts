import {
  ArrayMinSize,
  ArrayUnique,
  Equals,
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
  Length,
  MaxLength,
} from "class-validator";
import {
  AddressVisibility,
  MarketingChannel,
  SubmissionPartnerRole,
} from "@prisma/client";

export class PropertySubmissionAuthorizationDto {
  @IsString()
  @Length(2, 120)
  fullName!: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  agencyName?: string;

  @IsString()
  @Length(7, 30)
  phone!: string;

  @IsEmail()
  @MaxLength(254)
  email!: string;

  @IsEnum(SubmissionPartnerRole)
  role!: SubmissionPartnerRole;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique()
  @IsEnum(MarketingChannel, { each: true })
  marketingChannels!: MarketingChannel[];

  @IsBoolean()
  publicBuildingNameAllowed!: boolean;

  @IsEnum(AddressVisibility)
  addressVisibility!: AddressVisibility;

  @IsBoolean()
  @Equals(true, { message: "The authorization declaration must be accepted" })
  declarationAccepted!: true;
}
