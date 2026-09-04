import { Module } from "@nestjs/common";
import { AdminController } from "./admin.controller";
import { AdminService } from "./admin.service";
import { PrismaModule } from "../../prisma/prisma.module";
import { PropertiesModule } from "../properties/properties.module";
import { UsersModule } from "../users/users.module";
import { MessagesModule } from "../messages/messages.module";
import { InternalInvitationEmailService } from "./internal-invitation-email.service";
import { InternalInvitationsController } from "./internal-invitations.controller";

// Administration, moderation, audit (ADM-*, MGT-*).
// TODO: ajouter Controller(s), Service(s) et DTOs de ce module.
@Module({
  imports: [PrismaModule, PropertiesModule, UsersModule, MessagesModule],
  controllers: [AdminController, InternalInvitationsController],
  providers: [AdminService, InternalInvitationEmailService],
  exports: [AdminService],
})
export class AdminModule {}
