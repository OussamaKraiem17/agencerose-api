import { Module } from "@nestjs/common";
import { PrismaModule } from "../../prisma/prisma.module";
import { StorageModule } from "../../common/storage/storage.module";
import { ContentController } from "./content.controller";
import { ContentService } from "./content.service";

// Pages de contenu, guides, FAQ, SEO (CNT-*).
// TODO: ajouter Controller(s), Service(s) et DTOs de ce module.
@Module({
  imports: [PrismaModule, StorageModule],
  controllers: [ContentController],
  providers: [ContentService],
  exports: [],
})
export class ContentModule {}
