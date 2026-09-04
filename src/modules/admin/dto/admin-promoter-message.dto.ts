import { IsNotEmpty, IsString, MinLength } from "class-validator";

export class AdminPromoterMessageDto {
  @IsNotEmpty()
  @IsString()
  @MinLength(2)
  content: string;
}
