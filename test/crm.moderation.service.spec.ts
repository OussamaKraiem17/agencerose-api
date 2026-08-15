import { PropertyStatus } from '@prisma/client';
import { CrmService } from '../src/modules/crm/crm.service';

describe('CrmService property moderation assignments', () => {
  it('limits a CRM member to properties assigned to that member', async () => {
    const prisma: any = {
      property: {
        findMany: jest.fn().mockResolvedValue([]),
      },
    };
    const service = new CrmService(prisma, {} as any);

    await service.listModerationProperties({ userId: 'member-1', canViewAll: false });

    expect(prisma.property.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { status: PropertyStatus.PENDING_VERIFICATION, moderationAssigneeId: 'member-1' },
    }));
  });

  it('allows an admin to see the complete moderation queue', async () => {
    const prisma: any = {
      property: {
        findMany: jest.fn().mockResolvedValue([]),
      },
    };
    const service = new CrmService(prisma, {} as any);

    await service.listModerationProperties({ userId: 'admin-1', canViewAll: true });

    expect(prisma.property.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { status: PropertyStatus.PENDING_VERIFICATION },
    }));
  });
});
