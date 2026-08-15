import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Currency, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

type ExchangeRateView = {
  id: string;
  fromCurrency: Currency;
  toCurrency: Currency;
  rate: number;
  source: string;
  effectiveDate: Date;
};

@Injectable()
export class ExchangeRateService {
  constructor(private readonly prisma: PrismaService) {}

  async publishRate(
    fromCurrency: Currency,
    toCurrency: Currency,
    rate: number,
    source: string,
    effectiveDate?: Date | string,
  ) {
    if (!Number.isFinite(rate) || rate <= 0) {
      throw new BadRequestException('rate must be a positive finite number');
    }

    const date = effectiveDate ? new Date(effectiveDate) : new Date();
    if (Number.isNaN(date.getTime())) {
      throw new BadRequestException('effectiveDate must be a valid date');
    }

    const created = await this.prisma.exchangeRate.create({
      data: {
        fromCurrency,
        toCurrency,
        rate: new Prisma.Decimal(rate),
        source,
        effectiveDate: date,
      },
    });

    return {
      id: created.id,
      fromCurrency: created.fromCurrency,
      toCurrency: created.toCurrency,
      rate: Number(created.rate),
      source: created.source,
      effectiveDate: created.effectiveDate,
    };
  }

  async getLatestRate(fromCurrency: Currency, toCurrency: Currency): Promise<ExchangeRateView | null> {
    const rateRow = await this.prisma.exchangeRate.findFirst({
      where: {
        fromCurrency,
        toCurrency,
      },
      orderBy: [{ effectiveDate: 'desc' }, { createdAt: 'desc' }],
    });

    if (!rateRow) {
      return null;
    }

    return {
      id: rateRow.id,
      fromCurrency: rateRow.fromCurrency,
      toCurrency: rateRow.toCurrency,
      rate: Number(rateRow.rate),
      source: rateRow.source,
      effectiveDate: rateRow.effectiveDate,
    };
  }

  async convert(amount: number, fromCurrency: Currency, toCurrency: Currency) {
    if (!Number.isFinite(amount)) {
      throw new BadRequestException('amount must be a finite number');
    }

    if (fromCurrency === toCurrency) {
      return amount;
    }

    const latest = await this.getLatestRate(fromCurrency, toCurrency);
    if (!latest) {
      throw new NotFoundException(`No exchange rate available for ${fromCurrency} to ${toCurrency}`);
    }

    return amount * latest.rate;
  }
}
