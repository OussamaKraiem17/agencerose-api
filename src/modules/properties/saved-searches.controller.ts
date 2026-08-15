import { Body, Controller, Delete, Get, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CreateSavedSearchDto } from './dto/create-saved-search.dto';
import { UpdateSavedSearchDto } from './dto/update-saved-search.dto';
import { SavedSearchesService } from './saved-searches.service';

@ApiTags('properties')
@Controller('properties')
export class SavedSearchesController {
  constructor(private readonly savedSearchesService: SavedSearchesService) {}

  @Post('saved-searches')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Create a saved property search for the current user' })
  async create(@Req() req: any, @Body() dto: CreateSavedSearchDto) {
    const userId = req.user?.userId ?? req.user?.sub;
    return this.savedSearchesService.create(userId, dto);
  }

  @Get('saved-searches/me')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Get saved searches for the current user' })
  async findMine(@Req() req: any) {
    const userId = req.user?.userId ?? req.user?.sub;
    return this.savedSearchesService.findByUser(userId);
  }

  @Patch('saved-searches/:id')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Update a saved search belonging to the current user' })
  async update(@Req() req: any, @Param('id') id: string, @Body() dto: UpdateSavedSearchDto) {
    const userId = req.user?.userId ?? req.user?.sub;
    return this.savedSearchesService.update(id, userId, dto);
  }

  @Delete('saved-searches/:id')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Delete a saved search belonging to the current user' })
  async remove(@Req() req: any, @Param('id') id: string) {
    const userId = req.user?.userId ?? req.user?.sub;
    return this.savedSearchesService.remove(id, userId);
  }
}
