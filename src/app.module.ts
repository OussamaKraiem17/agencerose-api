import { Module } from "@nestjs/common";
import { APP_GUARD, APP_INTERCEPTOR } from "@nestjs/core";
import { ConfigModule } from "@nestjs/config";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";
import { PrismaModule } from "./prisma/prisma.module";
import { AppController } from "./app.controller";
import { AppService } from "./app.service";

import { AuthModule } from "./modules/auth/auth.module";
import { UsersModule } from "./modules/users/users.module";
import { PropertiesModule } from "./modules/properties/properties.module";
import { AgenciesModule } from "./modules/agencies/agencies.module";
import { AgentsModule } from "./modules/agents/agents.module";
import { PromotersModule } from "./modules/promoters/promoters.module";
import { ProgramsModule } from "./modules/programs/programs.module";
import { AppointmentsModule } from "./modules/appointments/appointments.module";
import { CrmModule } from "./modules/crm/crm.module";
import { FinanceModule } from "./modules/finance/finance.module";
import { NotificationsModule } from "./modules/notifications/notifications.module";
import { AdminModule } from "./modules/admin/admin.module";
import { ContentModule } from "./modules/content/content.module";
import { DiscoveryModule } from "./modules/discovery/discovery.module";
import { MessagesModule } from "./modules/messages/messages.module";
import { validateEnvironment } from "./config/environment.validation";
import { AuditLogInterceptor } from "./common/interceptors/audit-log.interceptor";
import { RATE_LIMITS } from "./config/rate-limit";
import { StorageModule } from "./common/storage/storage.module";
import { EstimationModule } from "./modules/estimation/estimation.module";

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnvironment }),
    ThrottlerModule.forRoot([{ name: "default", ...RATE_LIMITS.global }]),
    PrismaModule,
    StorageModule,

    // Modules metier - un module par domaine du cahier des charges
    AuthModule,
    UsersModule,
    PropertiesModule,
    AgenciesModule,
    AgentsModule,
    PromotersModule,
    ProgramsModule,
    AppointmentsModule,
    CrmModule,
    FinanceModule,
    NotificationsModule,
    AdminModule,
    ContentModule,
    DiscoveryModule,
    MessagesModule,
    EstimationModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_INTERCEPTOR, useClass: AuditLogInterceptor },
  ],
})
export class AppModule {}
