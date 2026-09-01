import { DiscoveryService } from '../src/modules/discovery/discovery.service';
import { PropertyStatus, VerificationStatus, PartnershipStatus, CampaignType, LotStatus } from '@prisma/client';

describe('DiscoveryService', () => {
  let prisma: any;
  let service: DiscoveryService;

  beforeEach(() => {
    prisma = {
      property: {
        findMany: jest.fn().mockResolvedValue([]),
        groupBy: jest.fn().mockResolvedValue([]),
      },
      agency: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      program: {
        findMany: jest.fn().mockResolvedValue([]),
      },
    };

    service = new DiscoveryService(prisma);
  });

  it('never includes non-PUBLISHED properties in featured/newest/verified lists', async () => {
    prisma.property.findMany.mockImplementation(async (args: { where?: any }) => {
      if (args.where?.status === PropertyStatus.PUBLISHED) {
        return [
          { id: 'p-1', status: PropertyStatus.PUBLISHED, isVerified: true, publishedAt: new Date('2026-08-01'), verifiedAt: new Date('2026-08-03') },
        ];
      }
      return [];
    });

    const result = await service.getHomepage(8);

    expect(result.featured).toEqual(expect.any(Array));
    expect(result.newest).toEqual(expect.any(Array));
    expect(result.verified).toEqual(expect.any(Array));
    expect(result.featured.every((item: any) => item.status === PropertyStatus.PUBLISHED)).toBe(true);
    expect(result.newest.every((item: any) => item.status === PropertyStatus.PUBLISHED)).toBe(true);
    expect(result.verified.every((item: any) => item.status === PropertyStatus.PUBLISHED)).toBe(true);
    expect(result.verified.every((item: any) => item.isVerified === true)).toBe(true);
  });

  it('featured excludes expired FEATURED premium campaigns', async () => {
    prisma.property.findMany.mockResolvedValue([
      { id: 'p-1', status: PropertyStatus.PUBLISHED, campaigns: [{ type: CampaignType.FEATURED, endDate: new Date('2099-01-01') }] },
    ]);

    await service.getHomepage(8);

    expect(prisma.property.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: PropertyStatus.PUBLISHED,
          campaigns: expect.objectContaining({ some: expect.objectContaining({ type: CampaignType.FEATURED }) }),
        }),
      }),
    );
  });

  it('redacts precise addresses from homepage property groups', async () => {
    prisma.property.findMany.mockResolvedValue([
      {
        id: 'private-address',
        status: PropertyStatus.PUBLISHED,
        exactLocationConsent: false,
        avenue: '10 Avenue des Orangers',
        landmark: 'Portail rouge',
        latitude: -4.321,
        longitude: 15.312,
      },
    ]);

    const result = await service.getHomepage(8);

    for (const property of [...result.featured, ...result.newest, ...result.verified]) {
      expect(property).toEqual(expect.objectContaining({
        avenue: null,
        landmark: null,
        latitude: null,
        longitude: null,
      }));
    }
  });

  it('neighborhoods counts only published properties in each commune', async () => {
    prisma.property.groupBy.mockResolvedValue([
      { commune: 'Gombe', _count: { _all: 3 } },
      { commune: 'Kinshasa', _count: { _all: 1 } },
    ]);

    const result = await service.getHomepage(8);

    expect(result.neighborhoods).toEqual([
      { commune: 'Gombe', count: 3 },
      { commune: 'Kinshasa', count: 1 },
    ]);
    expect(prisma.property.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ status: PropertyStatus.PUBLISHED }),
      }),
    );
  });

  it('getCities only returns distinct city values for the requested province without nulls or duplicates', async () => {
    prisma.property.findMany.mockImplementation(async (args: { where?: any }) => {
      const province = args.where?.province;
      const rows = [
        { city: 'Kinshasa', province: 'Kinshasa' },
        { city: 'Gombe', province: 'Kinshasa' },
        { city: 'Gombe', province: 'Kinshasa' },
        { city: null, province: 'Kinshasa' },
        { city: '', province: 'Kinshasa' },
        { city: 'Brazzaville', province: 'Republic of Congo' },
      ];

      return rows.filter((row) => !province || row.province === province).map((row) => ({ city: row.city, province: row.province }));
    });

    const result = await service.getCities('Kinshasa');

    expect(result).toEqual(['Gombe', 'Kinshasa']);
    expect(result.every((city: string) => city.trim().length > 0)).toBe(true);
    expect(result).not.toContain('Brazzaville');
  });

  it('getNeighborhoods returns unique non-empty values only for the provided commune', async () => {
    prisma.property.findMany.mockImplementation(async (args: { where?: any }) => {
      const commune = args.where?.commune;
      const rows = [
        { neighborhood: 'Makala', commune: 'Gombe' },
        { neighborhood: 'Makala', commune: 'Gombe' },
        { neighborhood: '  ', commune: 'Gombe' },
        { neighborhood: null, commune: 'Gombe' },
        { neighborhood: 'Bandalungwa', commune: 'Kinshasa' },
      ];

      return rows.filter((row) => !commune || row.commune === commune).map((row) => ({ neighborhood: row.neighborhood, commune: row.commune }));
    });

    const result = await service.getNeighborhoods('Gombe');

    expect(result).toEqual(['Makala']);
    expect(result.every((value: string) => value.trim().length > 0)).toBe(true);
    expect(result).not.toContain('Bandalungwa');
  });
});
