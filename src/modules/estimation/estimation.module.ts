import { Module } from "@nestjs/common";
import { PrismaModule } from "../../prisma/prisma.module";
import { MessagesModule } from "../messages/messages.module";
import { StorageModule } from "../../common/storage/storage.module";
import { EstimationController } from "./estimation.controller";
import { EstimationService } from "./estimation.service";

@Module({
  imports: [PrismaModule, MessagesModule, StorageModule],
  controllers: [EstimationController],
  providers: [EstimationService],
})
export class EstimationModule {}
