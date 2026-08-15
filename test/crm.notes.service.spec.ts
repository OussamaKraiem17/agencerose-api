import { NotFoundException } from '@nestjs/common';
import { CrmService } from '../src/modules/crm/crm.service';

describe('CrmService internal CRM notes', () => {
  let service: CrmService;
  let prisma: any;

  beforeEach(() => {
    prisma = {
      internalCrmClient: { findFirst: jest.fn() },
      property: { findUnique: jest.fn() },
      internalCrmNote: {
        create: jest.fn(),
        findMany: jest.fn(),
        count: jest.fn(),
        findFirst: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
        deleteMany: jest.fn(),
      },
    };
    service = new CrmService(prisma, {} as any);
  });

  it('persists a note with its client, property and author', async () => {
    prisma.internalCrmClient.findFirst.mockResolvedValue({ id: 'client-1' });
    prisma.property.findUnique.mockResolvedValue({ id: 'property-1' });
    prisma.internalCrmNote.create.mockResolvedValue({ id: 'note-1' });

    await service.createInternalNote({ userId: 'staff-1', canViewAll: true }, {
      clientId: 'client-1',
      propertyId: 'property-1',
      type: 'OUTBOUND_CALL' as any,
      result: 'ANSWERED' as any,
      summary: '  Client souhaite une visite  ',
      nextAction: '  Confirmer vendredi  ',
      occurredAt: '2026-08-14T09:00:00.000Z',
    });

    expect(prisma.internalCrmNote.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        clientId: 'client-1',
        propertyId: 'property-1',
        createdById: 'staff-1',
        type: 'OUTBOUND_CALL',
        result: 'ANSWERED',
        summary: 'Client souhaite une visite',
        nextAction: 'Confirmer vendredi',
        occurredAt: new Date('2026-08-14T09:00:00.000Z'),
      }),
    }));
  });

  it('does not persist a note for an archived or unknown client', async () => {
    prisma.internalCrmClient.findFirst.mockResolvedValue(null);

    await expect(service.createInternalNote({ userId: 'staff-1', canViewAll: false }, {
      clientId: 'client-unknown',
      type: 'NOTE' as any,
      summary: 'Test note',
    })).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.internalCrmNote.create).not.toHaveBeenCalled();
  });

  it('lists notes in reverse chronological order with pagination', async () => {
    prisma.internalCrmNote.findMany.mockResolvedValue([{ id: 'note-1' }]);
    prisma.internalCrmNote.count.mockResolvedValue(1);

    const result = await service.listInternalNotes({ userId: 'staff-1', canViewAll: false }, { clientId: 'client-1', page: 2, limit: 10 });

    expect(prisma.internalCrmNote.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ clientId: 'client-1', client: { archivedAt: null, createdById: 'staff-1' } }),
      orderBy: [{ occurredAt: 'desc' }, { createdAt: 'desc' }],
      skip: 10,
      take: 10,
    }));
    expect(result).toEqual({ items: [{ id: 'note-1' }], total: 1, page: 2, limit: 10 });
  });

  it('removes a note by id', async () => {
    prisma.internalCrmNote.deleteMany.mockResolvedValue({ count: 1 });
    await expect(service.deleteInternalNote({ userId: 'staff-1', canViewAll: true }, 'note-1')).resolves.toEqual({ id: 'note-1', deleted: true });
  });
});
