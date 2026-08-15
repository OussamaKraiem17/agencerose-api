import { IsNotEmpty, IsString, MinLength } from 'class-validator';

export class PromoterRequestDto {
  @IsNotEmpty()
  @IsString()
  @MinLength(2)
  companyName: string;
}
