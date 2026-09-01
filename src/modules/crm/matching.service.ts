import { Injectable, NotFoundException } from '@nestjs/common';
import {
  Currency,
  InternalCrmClient,
  Prisma,
  Property,
  PropertyStatus,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { ExchangeRateService } from '../finance/exchange-rate.service';
import { MatchingQueryDto } from './dto/matching.dto';
import type { InternalCrmAccess } from './crm.service';

type MatchProperty = Pick<
  Property,
  | 'id'
  | 'reference'
  | 'title'
  | 'type'
  | 'transactionType'
  | 'status'
  | 'price'
  | 'currency'
  | 'surfaceArea'
  | 'bedrooms'
  | 'bathrooms'
  | 'amenities'
  | 'province'
  | 'city'
  | 'commune'
  | 'neighborhood'
  | 'latitude'
  | 'longitude'
  | 'qualityScore'
> & { media: Array<{ url: string }> };

type FactorDirection = {
  score: number;
  weight: number;
};

export type MatchFactor = {
  key: string;
  label: string;
  clientValue: string | number | null;
  propertyValue: string | number | null;
  clientToProperty: FactorDirection | null;
  propertyToClient: FactorDirection | null;
  status: 'MATCH' | 'PARTIAL' | 'MISMATCH' | 'UNKNOWN';
  explanation: string;
  blocking?: boolean;
};

const ACTIVE_PROPERTY_STATUSES: PropertyStatus[] = [
  PropertyStatus.APPROVED,
  PropertyStatus.PUBLISHED,
];

const CLIENT_TO_PROPERTY_WEIGHTS = {
  transaction: 20,
  propertyType: 15,
  budget: 25,
  location: 15,
  bedrooms: 8,
  bathrooms: 5,
  furnished: 4,
  generator: 4,
  parking: 4,
} as const;

const PROPERTY_TO_CLIENT_WEIGHTS = {
  transaction: 18,
  propertyType: 13,
  budget: 28,
  location: 11,
  bedrooms: 7,
  bathrooms: 4,
  furnished: 3,
  generator: 3,
  parking: 3,
  readiness: 10,
} as const;

const PROPERTY_SELECT = {
  id: true,
  reference: true,
  title: true,
  type: true,
  transactionType: true,
  status: true,
  price: true,
  currency: true,
  surfaceArea: true,
  bedrooms: true,
  bathrooms: true,
  amenities: true,
  province: true,
  city: true,
  commune: true,
  neighborhood: true,
  latitude: true,
  longitude: true,
  qualityScore: true,
  media: { where: { type: 'PHOTO' }, orderBy: { order: 'asc' as const }, take: 1, select: { url: true } },
} satisfies Prisma.PropertySelect;

@Injectable()
export class MatchingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly exchangeRates: ExchangeRateService,
  ) {}

  async options(access: InternalCrmAccess) {
    const [clients, properties] = await Promise.all([
      this.prisma.internalCrmClient.findMany({
        where: { archivedAt: null, ...(!access.canViewAll ? { createdById: access.userId } : {}) },
        orderBy: { updatedAt: 'desc' },
        select: {
          id: true,
          fullName: true,
          preferredLocation: true,
          propertyTypeNeeded: true,
          budgetMin: true,
          budgetMax: true,
          currency: true,
        },
      }),
      this.prisma.property.findMany({
        where: { status: { in: ACTIVE_PROPERTY_STATUSES } },
        orderBy: { updatedAt: 'desc' },
        select: PROPERTY_SELECT,
      }),
    ]);
    return { clients, properties: properties.map((property) => this.propertyView(property)) };
  }

  async propertiesForClient(access: InternalCrmAccess, clientId: string, query: MatchingQueryDto) {
    const client = await this.findClient(access, clientId);
    const properties = await this.prisma.property.findMany({
      where: { status: { in: ACTIVE_PROPERTY_STATUSES } },
      orderBy: { updatedAt: 'desc' },
      select: PROPERTY_SELECT,
    });
    const matches = await Promise.all(properties.map((property) => this.calculate(client, property)));
    return {
      direction: 'CLIENT_TO_PROPERTY',
      client: this.clientView(client),
      matches: this.rank(matches, query),
      totalCandidates: matches.length,
    };
  }

  async clientsForProperty(access: InternalCrmAccess, propertyId: string, query: MatchingQueryDto) {
    const property = await this.findProperty(propertyId);
    const clients = await this.prisma.internalCrmClient.findMany({
      where: { archivedAt: null, ...(!access.canViewAll ? { createdById: access.userId } : {}) },
      orderBy: { updatedAt: 'desc' },
    });
    const matches = await Promise.all(clients.map((client) => this.calculate(client, property)));
    return {
      direction: 'PROPERTY_TO_CLIENT',
      property: this.propertyView(property),
      matches: this.rank(matches, query),
      totalCandidates: matches.length,
    };
  }

  async pair(access: InternalCrmAccess, clientId: string, propertyId: string) {
    const [client, property] = await Promise.all([
      this.findClient(access, clientId),
      this.findProperty(propertyId),
    ]);
    return this.calculate(client, property);
  }

  private async findClient(access: InternalCrmAccess, id: string) {
    const client = await this.prisma.internalCrmClient.findFirst({ where: { id, archivedAt: null, ...(!access.canViewAll ? { createdById: access.userId } : {}) } });
    if (!client) throw new NotFoundException('Client not found');
    return client;
  }

  private async findProperty(id: string) {
    const property = await this.prisma.property.findUnique({ where: { id }, select: PROPERTY_SELECT });
    if (!property) throw new NotFoundException('Property not found');
    return property;
  }

  private rank(matches: Awaited<ReturnType<MatchingService['calculate']>>[], query: MatchingQueryDto) {
    return matches
      .filter((match) => match.scores.global >= query.minScore)
      .sort((a, b) => {
        if (a.eligible !== b.eligible) return a.eligible ? -1 : 1;
        return b.scores.global - a.scores.global || b.scores.confidence - a.scores.confidence;
      })
      .slice(0, query.limit);
  }

  private async calculate(client: InternalCrmClient, property: MatchProperty) {
    const factors: MatchFactor[] = [];
    factors.push(this.transactionFactor(client, property));
    factors.push(this.propertyTypeFactor(client, property));
    factors.push(await this.budgetFactor(client, property));
    factors.push(this.locationFactor(client, property));
    factors.push(this.minimumFactor('bedrooms', 'Chambres', client.bedroomsNeeded, property.bedrooms));
    factors.push(this.minimumFactor('bathrooms', 'Salles de bain', client.bathroomsNeeded, property.bathrooms));
    factors.push(this.preferenceFactor('furnished', 'Meublé', client.furnishedPreference, property.amenities, ['meuble', 'furnished']));
    factors.push(this.preferenceFactor('generator', 'Groupe électrogène', client.generatorPreference, property.amenities, ['generateur', 'generator', 'groupe electrogene']));
    factors.push(this.preferenceFactor('parking', 'Parking', client.parkingPreference, property.amenities, ['parking', 'garage']));
    factors.push(this.readinessFactor(client));

    const clientToProperty = this.weightedScore(factors, 'clientToProperty');
    const propertyToClient = this.weightedScore(factors, 'propertyToClient');
    const blockers = factors.filter((factor) => factor.blocking).map((factor) => factor.explanation);
    const confidence = this.confidence(factors);
    let global = this.harmonicMean(clientToProperty, propertyToClient);
    if (blockers.length) global = Math.min(global, 49);

    const strengths = factors
      .filter((factor) => factor.status === 'MATCH')
      .map((factor) => factor.explanation);
    const warnings = factors
      .filter((factor) => factor.status === 'PARTIAL' || factor.status === 'MISMATCH')
      .map((factor) => factor.explanation);
    const missingData = factors
      .filter((factor) => factor.status === 'UNKNOWN')
      .map((factor) => factor.label);

    return {
      client: this.clientView(client),
      property: this.propertyView(property),
      eligible: blockers.length === 0,
      scores: { clientToProperty, propertyToClient, global, confidence },
      strengths,
      warnings,
      blockers,
      missingData,
      factors,
    };
  }

  private weightedScore(factors: MatchFactor[], direction: 'clientToProperty' | 'propertyToClient') {
    const available = factors.map((factor) => factor[direction]).filter((value): value is FactorDirection => value !== null);
    const weight = available.reduce((sum, value) => sum + value.weight, 0);
    if (!weight) return 0;
    return Math.round(available.reduce((sum, value) => sum + value.score * value.weight, 0) / weight);
  }

  private confidence(factors: MatchFactor[]) {
    const matchingFactors = factors.filter((factor) => factor.key !== 'readiness');
    const known = matchingFactors.filter((factor) => factor.status !== 'UNKNOWN').length;
    return Math.round((known / matchingFactors.length) * 100);
  }

  private harmonicMean(first: number, second: number) {
    return first + second === 0 ? 0 : Math.round((2 * first * second) / (first + second));
  }

  private transactionFactor(client: InternalCrmClient, property: MatchProperty): MatchFactor {
    const expected = this.transaction(client.requirementTransactionType);
    if (!expected) return this.unknownFactor('transaction', 'Transaction');
    const actual = property.transactionType;
    const matches = expected.includes(actual);
    return this.factor({
      key: 'transaction', label: 'Transaction', clientValue: client.requirementTransactionType,
      propertyValue: actual, score: matches ? 100 : 0,
      clientWeight: CLIENT_TO_PROPERTY_WEIGHTS.transaction,
      propertyWeight: PROPERTY_TO_CLIENT_WEIGHTS.transaction,
      explanation: matches ? 'Le type de transaction correspond' : 'Le type de transaction ne correspond pas',
      blocking: !matches,
    });
  }

  private propertyTypeFactor(client: InternalCrmClient, property: MatchProperty): MatchFactor {
    const expected = this.propertyType(client.propertyTypeNeeded);
    if (!expected) return this.unknownFactor('propertyType', 'Type de bien');
    const matches = expected.includes(property.type);
    return this.factor({
      key: 'propertyType', label: 'Type de bien', clientValue: client.propertyTypeNeeded,
      propertyValue: property.type, score: matches ? 100 : 0,
      clientWeight: CLIENT_TO_PROPERTY_WEIGHTS.propertyType,
      propertyWeight: PROPERTY_TO_CLIENT_WEIGHTS.propertyType,
      explanation: matches ? 'Le type de bien recherché correspond' : 'Le type de bien ne correspond pas à la recherche',
      blocking: !matches,
    });
  }

  private async budgetFactor(client: InternalCrmClient, property: MatchProperty): Promise<MatchFactor> {
    const min = this.number(client.budgetMin);
    const max = this.number(client.budgetMax);
    if (min === null && max === null) return this.unknownFactor('budget', 'Budget');
    const converted = await this.convertPrice(this.number(property.price) ?? 0, property.currency, client.currency);
    if (converted === null) {
      return {
        ...this.unknownFactor('budget', 'Budget'),
        clientValue: this.budgetLabel(min, max, client.currency),
        propertyValue: `${property.price.toString()} ${property.currency}`,
        explanation: `Taux de change ${property.currency}/${client.currency} indisponible`,
      };
    }
    let score = 100;
    let explanation = 'Le prix est compris dans le budget du client';
    let blocking = false;
    if (max !== null && converted > max) {
      const excess = (converted - max) / Math.max(max, 1);
      score = excess <= 0.05 ? 85 : excess <= 0.1 ? 70 : excess <= 0.2 ? 45 : excess <= 0.3 ? 20 : 0;
      explanation = `Le prix dépasse le budget maximum de ${Math.round(excess * 100)} %`;
      blocking = excess > 0.3;
    } else if (min !== null && converted < min) {
      const gap = (min - converted) / Math.max(min, 1);
      score = gap <= 0.2 ? 95 : 85;
      explanation = 'Le prix est inférieur au budget minimum indiqué';
    }
    return this.factor({
      key: 'budget', label: 'Budget', clientValue: this.budgetLabel(min, max, client.currency),
      propertyValue: `${Math.round(converted)} ${client.currency}`, score,
      clientWeight: CLIENT_TO_PROPERTY_WEIGHTS.budget,
      propertyWeight: PROPERTY_TO_CLIENT_WEIGHTS.budget,
      explanation, blocking,
    });
  }

  private locationFactor(client: InternalCrmClient, property: MatchProperty): MatchFactor {
    const clientLatitude = this.number(client.preferredLatitude);
    const clientLongitude = this.number(client.preferredLongitude);
    const radiusKm = this.number(client.preferredRadiusKm);
    const propertyLatitude = this.number(property.latitude);
    const propertyLongitude = this.number(property.longitude);
    if (
      clientLatitude !== null &&
      clientLongitude !== null &&
      radiusKm !== null &&
      radiusKm > 0 &&
      propertyLatitude !== null &&
      propertyLongitude !== null
    ) {
      const distanceKm = this.distanceKm(
        clientLatitude,
        clientLongitude,
        propertyLatitude,
        propertyLongitude,
      );
      const insideRadius = distanceKm <= radiusKm;
      const nearRadius = distanceKm <= radiusKm * 1.25;
      const score = insideRadius ? 100 : nearRadius ? 55 : 0;
      return this.factor({
        key: 'location',
        label: 'Localisation',
        clientValue: `${client.preferredLocation || 'Zone sélectionnée'} (${radiusKm} km)`,
        propertyValue: `${[property.neighborhood, property.commune, property.city].filter(Boolean).join(', ') || 'Bien géolocalisé'} (${distanceKm.toFixed(1)} km)`,
        score,
        clientWeight: CLIENT_TO_PROPERTY_WEIGHTS.location,
        propertyWeight: PROPERTY_TO_CLIENT_WEIGHTS.location,
        explanation: insideRadius
          ? 'Le bien se trouve dans le rayon recherché'
          : nearRadius
            ? 'Le bien se trouve légèrement au-delà du rayon recherché'
            : 'Le bien est hors du rayon recherché',
      });
    }
    if (!client.preferredLocation?.trim()) return this.unknownFactor('location', 'Localisation');
    const requested = this.locationParts(client.preferredLocation);
    const propertyLocations = [property.neighborhood, property.commune, property.city, property.province]
      .filter((value): value is string => Boolean(value))
      .map((value) => this.normalize(value));
    const exact = requested.some((part) => propertyLocations.some((location) => location === part || location.includes(part) || part.includes(location)));
    const requestedWords = new Set(requested.flatMap((part) => part.split(' ')).filter((word) => word.length > 2));
    const partial = propertyLocations.some((location) => [...requestedWords].some((word) => location.includes(word)));
    const score = exact ? 100 : partial ? 65 : 0;
    return this.factor({
      key: 'location', label: 'Localisation', clientValue: client.preferredLocation,
      propertyValue: [property.neighborhood, property.commune, property.city].filter(Boolean).join(', ') || null,
      score, clientWeight: CLIENT_TO_PROPERTY_WEIGHTS.location,
      propertyWeight: PROPERTY_TO_CLIENT_WEIGHTS.location,
      explanation: exact ? 'Le bien se trouve dans la zone recherchée' : partial ? 'La localisation correspond partiellement' : 'Le bien est hors de la zone recherchée',
    });
  }

  private minimumFactor(key: 'bedrooms' | 'bathrooms', label: string, needed: number | null, available: number | null): MatchFactor {
    if (needed === null || needed === undefined) return this.unknownFactor(key, label);
    if (available === null || available === undefined) return this.unknownFactor(key, label, needed);
    const difference = available - needed;
    const score = difference >= 0 ? 100 : difference === -1 ? 55 : 0;
    const weightA = CLIENT_TO_PROPERTY_WEIGHTS[key];
    const weightB = PROPERTY_TO_CLIENT_WEIGHTS[key];
    return this.factor({
      key, label, clientValue: needed, propertyValue: available, score,
      clientWeight: weightA, propertyWeight: weightB,
      explanation: difference >= 0 ? `${label} : minimum demandé respecté` : `${label} : il manque ${Math.abs(difference)}`,
      blocking: difference <= -2,
    });
  }

  private preferenceFactor(
    key: 'furnished' | 'generator' | 'parking',
    label: string,
    preference: string | null,
    amenities: string[],
    aliases: string[],
  ): MatchFactor {
    const normalizedPreference = this.normalize(preference ?? '');
    if (!normalizedPreference || normalizedPreference.includes('indifferent')) return this.unknownFactor(key, label);
    const available = amenities.some((amenity) => aliases.some((alias) => this.normalize(amenity).includes(this.normalize(alias))));
    const wants = ['oui', 'yes', 'avec'].includes(normalizedPreference);
    const matches = wants === available;
    return this.factor({
      key, label, clientValue: preference, propertyValue: available ? 'Oui' : 'Non', score: matches ? 100 : 0,
      clientWeight: CLIENT_TO_PROPERTY_WEIGHTS[key], propertyWeight: PROPERTY_TO_CLIENT_WEIGHTS[key],
      explanation: matches ? `${label} : préférence respectée` : `${label} : préférence non respectée`,
    });
  }

  private readinessFactor(client: InternalCrmClient): MatchFactor {
    let score = 35;
    const reasons: string[] = [];
    const priority = this.normalize(client.priority ?? '');
    const urgency = this.normalize(client.urgency ?? '');
    const stage = this.normalize(client.salesStage ?? '');
    if (priority === 'chaud') { score += 20; reasons.push('priorité chaude'); }
    else if (priority === 'tiede') { score += 10; reasons.push('priorité tiède'); }
    if (urgency.includes('immediat') || urgency.includes('semaine')) { score += 15; reasons.push('besoin urgent'); }
    else if (urgency.includes('mois')) score += 8;
    if (client.decisionMaker) { score += 15; reasons.push('client décideur'); }
    if (['besoin d options', 'options envoyees', 'visite planifiee', 'visite faite', 'negociation'].some((value) => stage.includes(value))) {
      score += 15;
      reasons.push('prospect qualifié');
    }
    score = Math.min(100, score);
    return {
      key: 'readiness', label: 'Maturité commerciale', clientValue: client.salesStage,
      propertyValue: null, clientToProperty: null,
      propertyToClient: { score, weight: PROPERTY_TO_CLIENT_WEIGHTS.readiness },
      status: score >= 70 ? 'MATCH' : score >= 50 ? 'PARTIAL' : 'MISMATCH',
      explanation: reasons.length ? `Client prêt : ${reasons.join(', ')}` : 'Maturité commerciale encore faible',
    };
  }

  private factor(input: {
    key: string; label: string; clientValue: string | number | null; propertyValue: string | number | null;
    score: number; clientWeight: number; propertyWeight: number; explanation: string; blocking?: boolean;
  }): MatchFactor {
    return {
      key: input.key, label: input.label, clientValue: input.clientValue, propertyValue: input.propertyValue,
      clientToProperty: { score: input.score, weight: input.clientWeight },
      propertyToClient: { score: input.score, weight: input.propertyWeight },
      status: input.score >= 85 ? 'MATCH' : input.score >= 45 ? 'PARTIAL' : 'MISMATCH',
      explanation: input.explanation, blocking: input.blocking,
    };
  }

  private unknownFactor(key: string, label: string, clientValue: string | number | null = null): MatchFactor {
    return {
      key, label, clientValue, propertyValue: null, clientToProperty: null, propertyToClient: null,
      status: 'UNKNOWN', explanation: `${label} non renseigné`,
    };
  }

  private transaction(value: string | null) {
    const normalized = this.normalize(value ?? '');
    if (!normalized) return null;
    if (normalized.includes('courte')) return ['RENTAL_SHORT'];
    if (normalized.includes('location') || normalized.includes('bail')) return ['RENTAL_LONG', 'RENTAL_SHORT'];
    if (normalized.includes('achat') || normalized.includes('vente')) return ['SALE', 'NEW_DEVELOPMENT'];
    if (normalized.includes('invest')) return ['INVESTMENT', 'SALE', 'NEW_DEVELOPMENT'];
    if (normalized.includes('commercial')) return ['COMMERCIAL'];
    return null;
  }

  private propertyType(value: string | null) {
    const normalized = this.normalize(value ?? '');
    if (!normalized) return null;
    const mappings: Array<[string[], string[]]> = [
      [['appartement', 'apartment', 'studio'], ['APARTMENT']],
      [['maison', 'house'], ['HOUSE']],
      [['villa'], ['VILLA']],
      [['terrain', 'land', 'parcelle'], ['LAND', 'LOT']],
      [['bureau', 'office'], ['OFFICE']],
      [['commerce', 'commercial', 'boutique'], ['COMMERCIAL']],
      [['lot'], ['LOT']],
    ];
    return mappings.find(([aliases]) => aliases.some((alias) => normalized.includes(alias)))?.[1] ?? null;
  }

  private async convertPrice(amount: number, from: Currency, to: Currency) {
    if (from === to) return amount;
    const direct = await this.exchangeRates.getLatestRate(from, to);
    if (direct) return amount * direct.rate;
    const inverse = await this.exchangeRates.getLatestRate(to, from);
    return inverse ? amount / inverse.rate : null;
  }

  private locationParts(value: string) {
    return value.split(/[,;/|]+/).map((part) => this.normalize(part)).filter(Boolean);
  }

  private normalize(value: string) {
    return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  }

  private number(value: unknown): number | null {
    if (value === null || value === undefined) return null;
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  }

  private distanceKm(
    firstLatitude: number,
    firstLongitude: number,
    secondLatitude: number,
    secondLongitude: number,
  ) {
    const radians = (value: number) => (value * Math.PI) / 180;
    const latitudeDelta = radians(secondLatitude - firstLatitude);
    const longitudeDelta = radians(secondLongitude - firstLongitude);
    const firstLatitudeRadians = radians(firstLatitude);
    const secondLatitudeRadians = radians(secondLatitude);
    const haversine =
      Math.sin(latitudeDelta / 2) ** 2 +
      Math.cos(firstLatitudeRadians) *
        Math.cos(secondLatitudeRadians) *
        Math.sin(longitudeDelta / 2) ** 2;
    return 6371 * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
  }

  private budgetLabel(min: number | null, max: number | null, currency: Currency) {
    if (min !== null && max !== null) return `${min}–${max} ${currency}`;
    if (max !== null) return `≤ ${max} ${currency}`;
    return `≥ ${min} ${currency}`;
  }

  private clientView(client: InternalCrmClient) {
    return {
      id: client.id, fullName: client.fullName, priority: client.priority, urgency: client.urgency,
      salesStage: client.salesStage, preferredLocation: client.preferredLocation,
      propertyTypeNeeded: client.propertyTypeNeeded, requirementTransactionType: client.requirementTransactionType,
      budgetMin: client.budgetMin, budgetMax: client.budgetMax, currency: client.currency,
      bedroomsNeeded: client.bedroomsNeeded, bathroomsNeeded: client.bathroomsNeeded,
    };
  }

  private propertyView(property: MatchProperty) {
    return {
      id: property.id, reference: property.reference, title: property.title, type: property.type,
      transactionType: property.transactionType, status: property.status, price: property.price,
      currency: property.currency, surfaceArea: property.surfaceArea, bedrooms: property.bedrooms,
      bathrooms: property.bathrooms, amenities: property.amenities, province: property.province,
      city: property.city, commune: property.commune, neighborhood: property.neighborhood,
      qualityScore: property.qualityScore, coverUrl: property.media[0]?.url ?? null,
    };
  }
}
