import { Module } from "@nestjs/common";
import { AgenciesController } from "./agencies.controller";
import { AgenciesService } from "./agencies.service";
import { AgencyPropertiesController } from "./agency-properties.controller";
import { AgencyInvitationEmailService } from "./agency-invitation-email.service";

// Agences partenaires, partenariats, abonnements (AGY-*, PRO-*).
// TODO: ajouter Controller(s), Service(s) et DTOs de ce module.
@Module({
  imports: [],
  controllers: [AgenciesController, AgencyPropertiesController],
  providers: [AgenciesService, AgencyInvitationEmailService],
  exports: [AgenciesService],
})
export class AgenciesModule {}
