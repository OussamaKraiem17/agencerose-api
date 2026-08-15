import { Controller, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { FavoritesService } from './favorites.service';

@ApiTags('properties')
@Controller('properties')
export class FavoritesController {
  constructor(private readonly favoritesService: FavoritesService) {}

  @Post(':id/favorite')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Toggle a favorite property for the current user' })
  async toggleFavorite(@Req() req: any, @Param('id') propertyId: string) {
    const userId = req.user?.userId ?? req.user?.sub;
    return this.favoritesService.toggleFavorite(userId, propertyId);
  }

  @Get('favorites/me')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Get favorites for the current user' })
  async getMyFavorites(@Req() req: any) {
    const userId = req.user?.userId ?? req.user?.sub;
    return this.favoritesService.findFavoritesForUser(userId);
  }
}
