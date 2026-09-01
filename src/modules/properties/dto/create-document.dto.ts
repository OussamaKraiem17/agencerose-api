import { ApiProperty } from "@nestjs/swagger";
import { IsEnum, IsOptional, IsString, IsUrl, Length } from "class-validator";

const DOCUMENT_TYPES = ["TITLE", "CONTRACT", "PROXY", "OTHER"] as const;

export class CreateDocumentDto {
  @ApiProperty({ enum: DOCUMENT_TYPES })
  @IsEnum(DOCUMENT_TYPES, {
    message: "Document type must be one of TITLE, CONTRACT, PROXY or OTHER",
  })
  type: (typeof DOCUMENT_TYPES)[number];

  @ApiProperty({ description: "Document name", required: false })
  @IsOptional()
  @IsString()
  @Length(1, 255)
  name?: string;

  @ApiProperty({ description: "Document URL" })
  @IsUrl({}, { message: "URL must be valid" })
  url: string;
}
