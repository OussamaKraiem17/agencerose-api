import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

// Service Prisma partage dans toute l'application.
// Etendre PrismaClient permet d'appeler directement this.prisma.property.findMany(), etc.
@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PrismaService.name);

  async onModuleInit() {
    try {
      await this.$connect();
      this.logger.log('Connexion PostgreSQL etablie via Prisma');
    } catch (error) {
      this.logger.warn(
        'PostgreSQL indisponible au démarrage : l’application continue en mode dégradé. Détails : ' +
          (error instanceof Error ? error.message : String(error)),
      );
    }
  }

  async onModuleDestroy() {
    try {
      await this.$disconnect();
    } catch (error) {
      this.logger.warn(
        'Déconnexion Prisma ignorée : ' +
          (error instanceof Error ? error.message : String(error)),
      );
    }
  }
}
