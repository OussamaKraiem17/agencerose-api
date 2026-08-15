import { Module } from '@nestjs/common';
import { CrmController } from './crm.controller';
import { CrmService } from './crm.service';
import { FinanceModule } from '../finance/finance.module';
import { MatchingService } from './matching.service';
import { PropertiesModule } from '../properties/properties.module';

// CRM Agence Rose - leads, pipeline, matching, follow-ups (CRM-001 a 020).
// TODO: ajouter Controller(s), Service(s) et DTOs de ce module.
@Module({
  imports: [FinanceModule, PropertiesModule],
  controllers: [CrmController],
  providers: [CrmService, MatchingService],
  exports: [CrmService, MatchingService],
})
export class CrmModule {}
