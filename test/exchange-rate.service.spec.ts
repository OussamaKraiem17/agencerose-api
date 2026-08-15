import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Currency } from '@prisma/client';
import { ExchangeRateService } from '../src/modules/finance/exchange-rate.service';

describe('ExchangeRateService', () => {
  let prisma: any;
  let service: ExchangeRateService;

  beforeEach(() => {
    prisma = {
      exchangeRate: {
        findFirst: jest.fn(),
        create: jest.fn(),
      },
    };

    service = new ExchangeRateService(prisma);
  });

  it('getLatestRate returns the row with the most recent effectiveDate for the pair', async () => {
    prisma.exchangeRate.findFirst.mockResolvedValue({
      id: 'r-2',
      fromCurrency: Currency.USD,
      toCurrency: Currency.CDF,
      rate: 2500,
      source: 'BOU',
      effectiveDate: new Date('2026-08-03T00:00:00.000Z'),
      createdAt: new Date('2026-08-02T00:00:00.000Z'),
    });

    const result = await service.getLatestRate(Currency.USD, Currency.CDF);

    expect(prisma.exchangeRate.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { fromCurrency: Currency.USD, toCurrency: Currency.CDF },
        orderBy: [{ effectiveDate: 'desc' }, { createdAt: 'desc' }],
      }),
    );
    expect(result?.id).toBe('r-2');
    expect(result?.rate).toBe(2500);
  });

  it('convert throws a clear exception when no rate exists for the requested pair', async () => {
    prisma.exchangeRate.findFirst.mockResolvedValue(null);

    await expect(service.convert(100, Currency.USD, Currency.CDF)).rejects.toThrow(NotFoundException);
    await expect(service.convert(100, Currency.USD, Currency.CDF)).rejects.toThrow(
      'No exchange rate available for USD to CDF',
    );
  });

  it('convert returns the same amount for same currency without querying a rate', async () => {
    const result = await service.convert(123.45, Currency.USD, Currency.USD);

    expect(result).toBe(123.45);
    expect(prisma.exchangeRate.findFirst).not.toHaveBeenCalled();
  });

  it('publishRate rejects invalid rate values', async () => {
    await expect(service.publishRate(Currency.USD, Currency.CDF, 0, 'BOU')).rejects.toThrow(BadRequestException);
  });
});
