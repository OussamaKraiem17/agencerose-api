import { Type } from 'class-transformer';
import { IsDate, IsEnum, IsNotEmpty, IsNumber, IsOptional, IsPositive, IsString } from 'class-validator';
import { Currency } from '@prisma/client';

export class PublishExchangeRateDto {
  @IsEnum(Currency)
  fromCurrency!: Currency;

  @IsEnum(Currency)
  toCurrency!: Currency;

  @IsNumber()
  @IsPositive()
  rate!: number;

  @IsString()
  @IsNotEmpty()
  source!: string;

  @IsOptional()
  @Type(() => Date)
  @IsDate()
  effectiveDate?: Date;
}
