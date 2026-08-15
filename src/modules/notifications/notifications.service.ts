import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";

const defaults = {
  emailEnabled: true,
  smsEnabled: false,
  whatsappEnabled: true,
  newMessageEnabled: true,
  listingStatusEnabled: true,
  appointmentReminderEnabled: false,
};

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  getPreferences(userId: string) {
    return this.prisma.notificationPreference.upsert({
      where: { userId },
      create: { userId, ...defaults },
      update: {},
    });
  }

  updatePreferences(userId: string, data: Partial<typeof defaults>) {
    return this.prisma.notificationPreference.upsert({
      where: { userId },
      create: { userId, ...defaults, ...data },
      update: data,
    });
  }
}
