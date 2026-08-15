import { NotificationsService } from "../src/modules/notifications/notifications.service";

describe("NotificationsService", () => {
  it("creates defaults when the user has no preferences", async () => {
    const prisma: any = {
      notificationPreference: { upsert: jest.fn().mockResolvedValue({}) },
    };
    const service = new NotificationsService(prisma);
    await service.getPreferences("user-1");
    expect(prisma.notificationPreference.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: "user-1" },
        create: expect.objectContaining({
          userId: "user-1",
          emailEnabled: true,
        }),
      }),
    );
  });

  it("persists only supplied preference changes", async () => {
    const prisma: any = {
      notificationPreference: { upsert: jest.fn().mockResolvedValue({}) },
    };
    const service = new NotificationsService(prisma);
    await service.updatePreferences("user-1", { smsEnabled: true });
    expect(prisma.notificationPreference.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ update: { smsEnabled: true } }),
    );
  });
});
