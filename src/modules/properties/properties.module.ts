import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { PropertiesController } from './properties.controller';
import { PropertiesService } from './properties.service';
import { FavoritesController } from './favorites.controller';
import { FavoritesService } from './favorites.service';
import { SavedSearchesController } from './saved-searches.controller';
import { SavedSearchesService } from './saved-searches.service';
import { MediaController } from './media.controller';
import { MediaService } from './media.service';
import { DocumentsController } from './documents.controller';
import { DocumentsService } from './documents.service';
import { GeocodingService } from './geocoding.service';
import { PropertyTranslationService } from './property-translation.service';

// Cycle de vie des biens, recherche, favoris (PUB-*, SEA-*, LIS-*, OWN-*).
@Module({
  imports: [PrismaModule],
  controllers: [
    PropertiesController,
    FavoritesController,
    SavedSearchesController,
    MediaController,
    DocumentsController,
  ],
  providers: [
    PropertiesService,
    FavoritesService,
    SavedSearchesService,
    MediaService,
    DocumentsService,
    GeocodingService,
    PropertyTranslationService,
  ],
  exports: [PropertiesService],
})
export class PropertiesModule {}
