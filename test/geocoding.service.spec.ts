import { GeocodingService } from '../src/modules/properties/geocoding.service';

describe('GeocodingService', () => {
  let service: GeocodingService;

  beforeEach(() => {
    process.env.MAPBOX_ACCESS_TOKEN = 'test-mapbox-token';
    service = new GeocodingService();
  });

  it('geocode returns null on Mapbox response without any result', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ features: [] }),
    }) as any;

    await expect(
      service.geocode({ avenue: 'Rue test', city: 'Kinshasa', province: 'Kinshasa' }),
    ).resolves.toBeNull();
  });

  it('geocode throws an explicit exception on Mapbox authentication failure', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({ message: 'Unauthorized' }),
    }) as any;

    await expect(
      service.geocode({ avenue: 'Rue test', city: 'Kinshasa', province: 'Kinshasa' }),
    ).rejects.toThrow('Mapbox authentication failed (401)');
  });
});
