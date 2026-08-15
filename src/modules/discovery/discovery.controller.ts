import { BadRequestException, Controller, Get, Query, ValidationPipe } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { DiscoveryService } from './discovery.service';
import { DiscoveryLocationLevel, DiscoveryLocationsDto } from './dto/discovery-locations.dto';

@ApiTags('discovery')
@Controller('discovery')
export class DiscoveryController {
  constructor(private readonly discoveryService: DiscoveryService) {}

  @Get('homepage')
  @ApiOperation({ summary: 'Get aggregated homepage discovery sections' })
  getHomepage(@Query('limit') limit?: number) {
    return this.discoveryService.getHomepage(limit);
  }

  @Get('locations')
  @ApiOperation({ summary: 'Get distinct location values for discovery search hierarchy' })
  async getLocations(@Query(new ValidationPipe({ transform: true, whitelist: true })) dto: DiscoveryLocationsDto) {
    if (!Object.values(DiscoveryLocationLevel).includes(dto.level)) {
      throw new BadRequestException('Invalid location level');
    }

    return this.discoveryService.getLocations(dto.level, dto.parent);
  }
}
