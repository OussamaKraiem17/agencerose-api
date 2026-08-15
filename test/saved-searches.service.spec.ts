import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { SavedSearchesService } from '../src/modules/properties/saved-searches.service';

describe('SavedSearchesService', () => {
  let service: SavedSearchesService;
  let prisma: any;

  beforeEach(() => {
    prisma = {
      savedSearch: {
        create: jest.fn(),
        findMany: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
    };
    service = new SavedSearchesService(prisma);
  });

  it('creates a saved search for the current user', async () => {
    prisma.savedSearch.create.mockResolvedValueOnce({ id: 'search-1', userId: 'user-1', criteria: { city: 'Paris' }, frequency: 'DAILY', isActive: true });

    const result = await service.create('user-1', { criteria: { city: 'Paris' }, frequency: 'DAILY' });

    expect(prisma.savedSearch.create).toHaveBeenCalledWith({
      data: { userId: 'user-1', criteria: { city: 'Paris' }, frequency: 'DAILY', isActive: true },
    });
    expect(result).toEqual({ id: 'search-1', userId: 'user-1', criteria: { city: 'Paris' }, frequency: 'DAILY', isActive: true });
  });

  it('prevents a user from updating a saved search owned by another user', async () => {
    prisma.savedSearch.findUnique.mockResolvedValueOnce({ id: 'search-1', userId: 'other-user', criteria: {}, frequency: 'DAILY', isActive: true });

    await expect(service.update('search-1', 'user-1', { isActive: false })).rejects.toThrow(ForbiddenException);
  });

  it('prevents a user from deleting a saved search owned by another user', async () => {
    prisma.savedSearch.findUnique.mockResolvedValueOnce({ id: 'search-1', userId: 'other-user', criteria: {}, frequency: 'DAILY', isActive: true });

    await expect(service.remove('search-1', 'user-1')).rejects.toThrow(ForbiddenException);
  });

  it('throws NotFoundException when updating a missing saved search', async () => {
    prisma.savedSearch.findUnique.mockResolvedValueOnce(null);

    await expect(service.update('search-99', 'user-1', { isActive: false })).rejects.toThrow(NotFoundException);
  });

  it('throws NotFoundException when deleting a missing saved search', async () => {
    prisma.savedSearch.findUnique.mockResolvedValueOnce(null);

    await expect(service.remove('search-99', 'user-1')).rejects.toThrow(NotFoundException);
  });
});
