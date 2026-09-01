import { MatchingService } from '../src/modules/crm/matching.service';

describe('MatchingService', () => {
  let service: MatchingService;
  let prisma: any;
  let exchangeRates: any;

  const client = {
    id: 'client-1',
    fullName: 'Sarah Mbala',
    archivedAt: null,
    requirementTransactionType: 'Location',
    propertyTypeNeeded: 'Appartement',
    preferredLocation: 'Gombe, Kinshasa',
    preferredLatitude: null,
    preferredLongitude: null,
    preferredRadiusKm: null,
    budgetMin: 1000,
    budgetMax: 1500,
    currency: 'USD',
    bedroomsNeeded: 2,
    bathroomsNeeded: 2,
    furnishedPreference: 'Oui',
    generatorPreference: 'Oui',
    parkingPreference: 'Oui',
    priority: 'Chaud',
    urgency: 'Immédiat',
    salesStage: "Besoin d'options",
    decisionMaker: true,
  };

  const property = {
    id: 'property-1',
    reference: 'AR-001',
    title: 'Appartement moderne à Gombe',
    type: 'APARTMENT',
    transactionType: 'RENTAL_LONG',
    status: 'PUBLISHED',
    price: 1300,
    currency: 'USD',
    surfaceArea: 140,
    bedrooms: 3,
    bathrooms: 2,
    amenities: ['Meublé', 'Parking', 'Groupe électrogène'],
    province: 'Kinshasa',
    city: 'Kinshasa',
    commune: 'Gombe',
    neighborhood: null,
    latitude: -4.3094,
    longitude: 15.2896,
    qualityScore: 90,
    media: [{ url: 'https://example.com/photo.jpg' }],
  };

  beforeEach(() => {
    prisma = {
      internalCrmClient: {
        findFirst: jest.fn().mockResolvedValue(client),
        findMany: jest.fn(),
      },
      property: {
        findUnique: jest.fn().mockResolvedValue(property),
        findMany: jest.fn(),
      },
    };
    exchangeRates = { getLatestRate: jest.fn().mockResolvedValue(null) };
    service = new MatchingService(prisma, exchangeRates);
  });

  it('returns a strong explainable match when the property satisfies the client', async () => {
    const result = await service.pair({ userId: 'staff-1', canViewAll: true }, client.id, property.id);

    expect(result.eligible).toBe(true);
    expect(result.scores.clientToProperty).toBe(100);
    expect(result.scores.propertyToClient).toBe(100);
    expect(result.scores.global).toBe(100);
    expect(result.scores.confidence).toBe(100);
    expect(result.blockers).toEqual([]);
    expect(result.factors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: 'budget', status: 'MATCH' }),
        expect.objectContaining({ key: 'location', status: 'MATCH' }),
        expect.objectContaining({ key: 'readiness', propertyToClient: { score: 100, weight: 10 } }),
      ]),
    );
  });

  it('caps the global score and exposes blockers for an incompatible transaction and type', async () => {
    prisma.property.findUnique.mockResolvedValue({
      ...property,
      type: 'LAND',
      transactionType: 'SALE',
    });

    const result = await service.pair({ userId: 'staff-1', canViewAll: true }, client.id, property.id);

    expect(result.eligible).toBe(false);
    expect(result.scores.global).toBeLessThanOrEqual(49);
    expect(result.blockers).toEqual(
      expect.arrayContaining([
        'Le type de transaction ne correspond pas',
        'Le type de bien ne correspond pas à la recherche',
      ]),
    );
  });

  it('uses the latest exchange rate when property and client currencies differ', async () => {
    prisma.property.findUnique.mockResolvedValue({ ...property, price: 2800000, currency: 'CDF' });
    exchangeRates.getLatestRate.mockImplementation(async (from: string, to: string) =>
      from === 'CDF' && to === 'USD' ? { rate: 0.0005 } : null,
    );

    const result = await service.pair({ userId: 'staff-1', canViewAll: true }, client.id, property.id);
    const budget = result.factors.find((factor) => factor.key === 'budget');

    expect(exchangeRates.getLatestRate).toHaveBeenCalledWith('CDF', 'USD');
    expect(budget).toEqual(expect.objectContaining({ propertyValue: '1400 USD', status: 'MATCH' }));
  });

  it('uses the selected geographic radius when client and property coordinates are available', async () => {
    prisma.internalCrmClient.findFirst.mockResolvedValue({
      ...client,
      preferredLatitude: -4.3094,
      preferredLongitude: 15.2896,
      preferredRadiusKm: 5,
    });

    const result = await service.pair({ userId: 'staff-1', canViewAll: true }, client.id, property.id);
    const location = result.factors.find((factor) => factor.key === 'location');

    expect(location).toEqual(
      expect.objectContaining({
        status: 'MATCH',
        explanation: 'Le bien se trouve dans le rayon recherché',
      }),
    );
  });

  it('marks a property outside the selected geographic radius as a mismatch', async () => {
    prisma.internalCrmClient.findFirst.mockResolvedValue({
      ...client,
      preferredLatitude: -4.3094,
      preferredLongitude: 15.2896,
      preferredRadiusKm: 2,
    });
    prisma.property.findUnique.mockResolvedValue({
      ...property,
      latitude: -4.4419,
      longitude: 15.2663,
    });

    const result = await service.pair({ userId: 'staff-1', canViewAll: true }, client.id, property.id);
    const location = result.factors.find((factor) => factor.key === 'location');

    expect(location).toEqual(
      expect.objectContaining({
        status: 'MISMATCH',
        explanation: 'Le bien est hors du rayon recherché',
      }),
    );
  });

  it('sorts eligible matches first and applies the requested result limit', async () => {
    prisma.property.findMany.mockResolvedValue([
      { ...property, id: 'bad', type: 'LAND' },
      { ...property, id: 'good' },
    ]);

    const result = await service.propertiesForClient({ userId: 'staff-1', canViewAll: true }, client.id, { limit: 1, minScore: 0 });

    expect(result.totalCandidates).toBe(2);
    expect(result.matches).toHaveLength(1);
    expect(result.matches[0].property.id).toBe('good');
  });
});
