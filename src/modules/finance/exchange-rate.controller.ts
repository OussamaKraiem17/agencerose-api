import { Body, Controller, Get, NotFoundException, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Currency } from '@prisma/client';
import { Roles } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PublishExchangeRateDto } from './dto/publish-exchange-rate.dto';
import { ExchangeRateService } from './exchange-rate.service';

@ApiTags('exchange-rates')
@Controller('exchange-rates')
export class ExchangeRateController {
  constructor(private readonly exchangeRateService: ExchangeRateService) {}

  @Get('latest')
  @ApiOperation({ summary: 'Get the latest public exchange rate for a currency pair' })
  async getLatestRate(@Query('from') from: Currency, @Query('to') to: Currency) {
    const latest = await this.exchangeRateService.getLatestRate(from, to);
    if (!latest) {
      throw new NotFoundException(`No exchange rate available for ${from} to ${to}`);
    }

    return {
      rate: latest.rate,
      source: latest.source,
      effectiveDate: latest.effectiveDate.toISOString(),
    };
  }

  @Post()
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'FINANCE')
  @ApiOperation({ summary: 'Publish a new exchange rate for a currency pair' })
  publishRate(@Body() dto: PublishExchangeRateDto) {
    return this.exchangeRateService.publishRate(
      dto.fromCurrency,
      dto.toCurrency,
      dto.rate,
      dto.source,
      dto.effectiveDate,
    );
  }
}
