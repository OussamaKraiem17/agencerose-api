import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from "@nestjs/common";
import {
  ExternalRole,
  InternalRole,
  PartnershipStatus,
  Prisma,
  PropertyStatus,
  PropertyType,
  TransactionType,
  UserStatus,
  VerificationStatus,
} from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { GeocodingService } from "./geocoding.service";
import { PropertyTranslationService } from "./property-translation.service";
import {
  canManageProperty,
  propertyAccessInclude,
  propertyPublicInclude,
  PropertyWithAccess,
  toPublicProperty,
  withoutAccessRelations,
} from "./property-access";
import {
  SearchPropertyDto,
  SearchPublicPropertyDto,
} from "./dto/search-property.dto";
import { PropertySubmissionAuthorizationDto } from "./dto/property-submission-authorization.dto";
import { normalizePropertyPricing } from "./property-pricing";

const SENSITIVE_ADDRESS_FIELDS = [
  "province",
  "city",
  "commune",
  "neighborhood",
  "avenue",
  "landmark",
  "latitude",
  "longitude",
  "exactLocationConsent",
] as const;

const TRANSITIONS: Record<PropertyStatus, PropertyStatus[]> = {
  DRAFT: [
    PropertyStatus.PENDING_VERIFICATION,
    PropertyStatus.PENDING_DOCUMENTS,
    PropertyStatus.ARCHIVED,
  ],
  PENDING_VERIFICATION: [
    PropertyStatus.UNDER_REVIEW,
    PropertyStatus.CORRECTION_REQUESTED,
    PropertyStatus.REJECTED,
    PropertyStatus.ARCHIVED,
  ],
  PENDING_DOCUMENTS: [PropertyStatus.PENDING_MANDATE, PropertyStatus.ARCHIVED],
  PENDING_MANDATE: [PropertyStatus.UNDER_REVIEW, PropertyStatus.ARCHIVED],
  UNDER_REVIEW: [
    PropertyStatus.APPROVED,
    PropertyStatus.CORRECTION_REQUESTED,
    PropertyStatus.REJECTED,
    PropertyStatus.ARCHIVED,
  ],
  CORRECTION_REQUESTED: [PropertyStatus.UNDER_REVIEW, PropertyStatus.ARCHIVED],
  REJECTED: [PropertyStatus.ARCHIVED],
  APPROVED: [PropertyStatus.PUBLISHED, PropertyStatus.ARCHIVED],
  PUBLISHED: [
    PropertyStatus.OPTIONED,
    PropertyStatus.SUSPENDED,
    PropertyStatus.ARCHIVED,
  ],
  OPTIONED: [
    PropertyStatus.SOLD_RENTED,
    PropertyStatus.SUSPENDED,
    PropertyStatus.ARCHIVED,
  ],
  SOLD_RENTED: [PropertyStatus.ARCHIVED],
  SUSPENDED: [PropertyStatus.UNDER_REVIEW, PropertyStatus.ARCHIVED],
  ARCHIVED: [],
};

const SEARCH_CLUSTER_THRESHOLD = 200;
const EARTH_RADIUS_KM = 6371;

type PropertySearchCriteria = SearchPublicPropertyDto & {
  status?: PropertyStatus;
};

type GeoCoordinates = {
  latitude: number | null;
  longitude: number | null;
};

@Injectable()
export class PropertiesService {
  private readonly logger = new Logger(PropertiesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly geocodingService: GeocodingService = new GeocodingService(),
    @Optional()
    private readonly translationService?: PropertyTranslationService,
  ) {}

  private static generateReference(): string {
    const year = new Date().getFullYear();
    const suffix = Math.floor(100000 + Math.random() * 900000);
    return `AR-${year}-${suffix}`;
  }

  private async generateUniqueReference(): Promise<string> {
    let reference = PropertiesService.generateReference();
    let attempt = 0;

    while (attempt < 10) {
      const existing = await this.prisma.property.findUnique({
        where: { reference },
        select: { id: true },
      });

      if (!existing) {
        return reference;
      }

      reference = PropertiesService.generateReference();
      attempt += 1;
    }

    throw new BadRequestException(
      "Unable to generate a unique property reference",
    );
  }

  private async findProperty(propertyId: string) {
    const property = await this.prisma.property.findUnique({
      where: { id: propertyId },
      include: propertyAccessInclude,
    });
    if (!property) {
      throw new NotFoundException("Property not found");
    }
    return property;
  }

  async findById(propertyId: string) {
    return toPublicProperty(
      withoutAccessRelations(await this.findProperty(propertyId)),
    );
  }

  async findAccessibleById(
    propertyId: string,
    userId?: string,
    isInternal = false,
    language: "fr" | "en" = "fr",
  ) {
    const property = await this.findProperty(propertyId);

    const canManage = Boolean(userId && canManageProperty(property, userId));

    if (
      property.status === PropertyStatus.PUBLISHED ||
      isInternal ||
      canManage
    ) {
      const result = withoutAccessRelations(property);
      const translated = await this.translationService?.ensureTranslation(
        result.id,
        result.title,
        result.description,
        language,
      );
      const publicProperty = toPublicProperty(
        translated
          ? {
              ...result,
              title: translated.title,
              description: translated.description ?? result.description,
            }
          : result,
        language,
      );
      return canManage || isInternal
        ? { ...publicProperty, price: property.price, priceType: property.priceType, priceMin: property.priceMin, priceMax: property.priceMax }
        : publicProperty;
    }

    throw new ForbiddenException("Property is not available for your account");
  }

  async findDraftsForUser(userId: string) {
    return this.prisma.property.findMany({
      where: {
        status: {
          in: [PropertyStatus.DRAFT, PropertyStatus.CORRECTION_REQUESTED],
        },
        OR: [
          { owner: { userId } },
          { agent: { userId } },
          { agency: { agents: { some: { userId } } } },
        ],
      },
      include: {
        media: { orderBy: { order: "asc" } },
        documents: { orderBy: { uploadedAt: "asc" } },
        statusHistory: { orderBy: { changedAt: "desc" }, take: 5 },
      },
      orderBy: { updatedAt: "desc" },
    });
  }

  async findListingsForUser(userId: string) {
    return this.prisma.property.findMany({
      where: {
        OR: [
          { owner: { userId } },
          { agent: { userId } },
          { agency: { agents: { some: { userId } } } },
        ],
      },
      include: {
        media: { orderBy: { order: "asc" } },
        documents: { orderBy: { uploadedAt: "asc" } },
        statusHistory: { orderBy: { changedAt: "desc" }, take: 10 },
      },
      orderBy: { updatedAt: "desc" },
    });
  }

  private authorizeUpdate(
    property: PropertyWithAccess,
    userId: string,
    allowInternal = false,
  ) {
    if (allowInternal || canManageProperty(property, userId)) {
      return;
    }
    throw new ForbiddenException(
      "User is not authorized to update this property",
    );
  }

  private async resolveCreatorProfiles(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        roles: true,
        ownerProfile: true,
        agentProfile: {
          include: {
            agency: {
              select: {
                verificationStatus: true,
                partnershipStatus: true,
              },
            },
          },
        },
      },
    });

    if (!user) {
      throw new NotFoundException("User not found");
    }

    const roles = new Set(user.roles.map((assignment) => assignment.role));
    let ownerProfile = user.ownerProfile;
    let agentProfile = user.agentProfile;

    if (roles.has(ExternalRole.OWNER) && !ownerProfile) {
      ownerProfile = await this.prisma.ownerProfile.upsert({
        where: { userId },
        update: {},
        create: { userId },
      });
    }

    if (roles.has(ExternalRole.AGENT) && !agentProfile) {
      const createdAgentProfile = await this.prisma.agentProfile.upsert({
        where: { userId },
        update: {},
        create: {
          userId,
          specialties: [],
          languages: [],
        },
      });
      agentProfile = { ...createdAgentProfile, agency: null };
    }

    if (!ownerProfile && !agentProfile) {
      throw new ForbiddenException(
        "An owner or agent profile is required to create a property",
      );
    }

    return { ownerProfile, agentProfile };
  }

  private hasAddressChanged(previous: any, next: any) {
    return [
      "province",
      "city",
      "commune",
      "neighborhood",
      "avenue",
      "landmark",
    ].some((field) => previous?.[field] !== next?.[field]);
  }

  private async tryAutoGeocode(
    propertyId: string,
    input: {
      avenue?: string | null;
      landmark?: string | null;
      neighborhood?: string | null;
      commune?: string | null;
      city?: string | null;
      province?: string | null;
    },
  ) {
    try {
      const geocode = await this.geocodingService.geocode(input);
      if (!geocode) return;

      await this.prisma.property.update({
        where: { id: propertyId },
        data: {
          latitude: geocode.latitude,
          longitude: geocode.longitude,
        },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `Automatic geocoding skipped for property ${propertyId}: ${message}`,
      );
    }
  }

  private isInternalSearchAuthorized(requesterRoles: string[]) {
    const allowedRoles: string[] = [
      ExternalRole.AGENT,
      InternalRole.ADMIN,
      InternalRole.SUPER_ADMIN,
    ];
    return (
      Array.isArray(requesterRoles) &&
      requesterRoles.some((role) => allowedRoles.includes(role))
    );
  }

  private buildSearchWhere(
    dto: PropertySearchCriteria,
    includeStatus = true,
  ): Prisma.PropertyWhereInput {
    const filters: Prisma.PropertyWhereInput[] = [];

    if (dto.type) filters.push({ type: dto.type });
    if (dto.types?.length) filters.push({ type: { in: dto.types } });
    if (dto.transactionType)
      filters.push({ transactionType: dto.transactionType });
    if (dto.transactionTypes?.length)
      filters.push({ transactionType: { in: dto.transactionTypes } });
    if (dto.city)
      filters.push({ city: { contains: dto.city, mode: "insensitive" } });
    if (dto.commune)
      filters.push({ commune: { contains: dto.commune, mode: "insensitive" } });
    if (dto.province)
      filters.push({
        province: { contains: dto.province, mode: "insensitive" },
      });
    if (dto.bedrooms !== undefined)
      filters.push({ bedrooms: { gte: dto.bedrooms } });
    if (dto.bathrooms !== undefined)
      filters.push({ bathrooms: { gte: dto.bathrooms } });
    if (dto.isVerified !== undefined)
      filters.push({ isVerified: dto.isVerified });

    if (this.hasBounds(dto)) {
      const minLatitude = Math.min(dto.boundsNorth, dto.boundsSouth);
      const maxLatitude = Math.max(dto.boundsNorth, dto.boundsSouth);
      const minLongitude = Math.min(dto.boundsEast, dto.boundsWest);
      const maxLongitude = Math.max(dto.boundsEast, dto.boundsWest);

      filters.push({
        latitude: { gte: minLatitude, lte: maxLatitude },
        longitude: { gte: minLongitude, lte: maxLongitude },
      });
    }

    if (this.hasRadius(dto)) {
      filters.push(
        this.buildRadiusBoundsWhere(dto.latitude, dto.longitude, dto.radiusKm),
      );
    }

    if (dto.minPrice !== undefined || dto.maxPrice !== undefined) {
      const priceFilter: Prisma.DecimalFilter = {};
      if (dto.minPrice !== undefined) priceFilter.gte = dto.minPrice;
      if (dto.maxPrice !== undefined) priceFilter.lte = dto.maxPrice;
      filters.push({
        OR: [
          { priceType: "FIXED", price: priceFilter },
          {
            priceType: "RANGE",
            ...(dto.maxPrice !== undefined ? { priceMin: { lte: dto.maxPrice } } : {}),
            ...(dto.minPrice !== undefined ? { priceMax: { gte: dto.minPrice } } : {}),
          },
        ],
      });
    }

    if (dto.minSurfaceArea !== undefined || dto.maxSurfaceArea !== undefined) {
      const surfaceFilter: Prisma.DecimalNullableFilter = {};
      if (dto.minSurfaceArea !== undefined)
        surfaceFilter.gte = dto.minSurfaceArea;
      if (dto.maxSurfaceArea !== undefined)
        surfaceFilter.lte = dto.maxSurfaceArea;
      filters.push({ surfaceArea: surfaceFilter });
    }

    if (dto.amenities?.length) {
      filters.push({ amenities: { hasEvery: dto.amenities } });
    }

    if (dto.query) {
      filters.push({
        OR: [
          { title: { contains: dto.query, mode: "insensitive" } },
          { description: { contains: dto.query, mode: "insensitive" } },
          { reference: { contains: dto.query, mode: "insensitive" } },
          { city: { contains: dto.query, mode: "insensitive" } },
          { commune: { contains: dto.query, mode: "insensitive" } },
          { neighborhood: { contains: dto.query, mode: "insensitive" } },
          { province: { contains: dto.query, mode: "insensitive" } },
          { avenue: { contains: dto.query, mode: "insensitive" } },
          { landmark: { contains: dto.query, mode: "insensitive" } },
        ],
      });
    }

    if (includeStatus && dto.status) {
      filters.push({ status: dto.status });
    }

    return filters.length ? { AND: filters } : {};
  }

  private buildOrderBy(
    dto: SearchPublicPropertyDto,
  ): Prisma.PropertyOrderByWithRelationInput[] {
    const sortBy = dto.sortBy || "createdAt";
    const sortOrder = dto.sortOrder || "desc";
    const primary: Prisma.PropertyOrderByWithRelationInput =
      sortBy === "price"
        ? { price: sortOrder }
        : sortBy === "surfaceArea"
          ? { surfaceArea: sortOrder }
          : { createdAt: sortOrder };

    return [primary, { id: "asc" }];
  }

  async searchPublic(
    dto: SearchPublicPropertyDto & { status?: PropertyStatus },
  ) {
    const page = dto.page ?? 1;
    const limit = dto.limit ?? 20;
    const boundsValues = [
      dto.boundsNorth,
      dto.boundsSouth,
      dto.boundsEast,
      dto.boundsWest,
    ];
    const radiusValues = [dto.latitude, dto.longitude, dto.radiusKm];
    const hasPartialBounds =
      boundsValues.some((value) => value !== undefined) &&
      boundsValues.some((value) => value === undefined);
    const hasPartialRadius =
      radiusValues.some((value) => value !== undefined) &&
      radiusValues.some((value) => value === undefined);

    if (hasPartialBounds) {
      throw new BadRequestException(
        "A bounding box search requires all four bounds values together: boundsNorth, boundsSouth, boundsEast, boundsWest",
      );
    }

    if (hasPartialRadius) {
      throw new BadRequestException(
        "A radius search requires latitude, longitude and radiusKm together",
      );
    }

    const hasBounds = this.hasBounds(dto);

    const hasRadius = this.hasRadius(dto);

    if (hasBounds && hasRadius) {
      throw new BadRequestException(
        "Bounding box and radius searches cannot be combined in the same request. Use either boundsNorth/boundsSouth/boundsEast/boundsWest or latitude/longitude/radiusKm, not both.",
      );
    }

    const where: Prisma.PropertyWhereInput = {
      ...this.buildSearchWhere(dto, false),
      status: PropertyStatus.PUBLISHED,
    };
    const orderBy = this.buildOrderBy(dto);

    if (hasRadius) {
      return this.searchPublicByRadius(dto, where, orderBy, page, limit);
    }

    const [items, total] = await Promise.all([
      this.prisma.property.findMany({
        where,
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
        include: propertyPublicInclude,
      }),
      this.prisma.property.count({ where }),
    ]);

    const localizedItems = await Promise.all(
      items.map(async (item) => {
        const translated = await this.translationService?.ensureTranslation(
          item.id,
          item.title,
          item.description,
          dto.language,
        );
        return toPublicProperty(
          translated
            ? {
                ...item,
                title: translated.title,
                description: translated.description ?? item.description,
              }
            : item,
          dto.language,
        );
      }),
    );

    return {
      items: localizedItems,
      total,
      page,
      limit,
      clustered: total > SEARCH_CLUSTER_THRESHOLD,
    };
  }

  private hasRadius(
    dto: Pick<SearchPublicPropertyDto, "latitude" | "longitude" | "radiusKm">,
  ): dto is typeof dto & {
    latitude: number;
    longitude: number;
    radiusKm: number;
  } {
    return (
      dto.latitude !== undefined &&
      dto.longitude !== undefined &&
      dto.radiusKm !== undefined
    );
  }

  private hasBounds(
    dto: Pick<
      SearchPublicPropertyDto,
      "boundsNorth" | "boundsSouth" | "boundsEast" | "boundsWest"
    >,
  ): dto is typeof dto & {
    boundsNorth: number;
    boundsSouth: number;
    boundsEast: number;
    boundsWest: number;
  } {
    return (
      dto.boundsNorth !== undefined &&
      dto.boundsSouth !== undefined &&
      dto.boundsEast !== undefined &&
      dto.boundsWest !== undefined
    );
  }

  private async searchPublicByRadius(
    dto: SearchPublicPropertyDto & {
      latitude: number;
      longitude: number;
      radiusKm: number;
    },
    where: Prisma.PropertyWhereInput,
    orderBy: Prisma.PropertyOrderByWithRelationInput[],
    page: number,
    limit: number,
  ) {
    const candidates = await this.prisma.property.findMany({
      where,
      orderBy,
      select: { id: true, latitude: true, longitude: true },
    });
    const isWithinRadius = this.buildGeoFilter(
      dto.latitude,
      dto.longitude,
      dto.radiusKm,
    );
    const matchingIds = candidates
      .filter(isWithinRadius)
      .map((property) => property.id);
    const total = matchingIds.length;
    const pageIds = matchingIds.slice((page - 1) * limit, page * limit);

    if (pageIds.length === 0) {
      return {
        items: [],
        total,
        page,
        limit,
        clustered: total > SEARCH_CLUSTER_THRESHOLD,
      };
    }

    const pageItems = await this.prisma.property.findMany({
      where: { id: { in: pageIds } },
      include: propertyPublicInclude,
    });
    const itemsById = new Map(
      pageItems.map((property) => [property.id, property]),
    );
    const localizedItems = await Promise.all(
      pageIds.map(async (id) => {
        const item = itemsById.get(id);
        if (!item) return null;
        const translated = await this.translationService?.ensureTranslation(
          item.id,
          item.title,
          item.description,
          dto.language,
        );
        return toPublicProperty(
          translated
            ? {
                ...item,
                title: translated.title,
                description: translated.description ?? item.description,
              }
            : item,
          dto.language,
        );
      }),
    ).then((items) =>
      items.filter((item): item is NonNullable<typeof item> => item !== null),
    );

    return {
      items: localizedItems,
      total,
      page,
      limit,
      clustered: total > SEARCH_CLUSTER_THRESHOLD,
    };
  }

  private buildRadiusBoundsWhere(
    latitude: number,
    longitude: number,
    radiusKm: number,
  ): Prisma.PropertyWhereInput {
    const latitudeDelta = (radiusKm / EARTH_RADIUS_KM) * (180 / Math.PI);
    const latitudeRadians = (latitude * Math.PI) / 180;
    const cosine = Math.abs(Math.cos(latitudeRadians));
    const longitudeDelta =
      cosine < 1e-12 ? 180 : Math.min(180, latitudeDelta / cosine);
    const minLongitude = longitude - longitudeDelta;
    const maxLongitude = longitude + longitudeDelta;
    const longitudeFilter: Prisma.PropertyWhereInput =
      minLongitude < -180
        ? {
            OR: [
              { longitude: { gte: minLongitude + 360 } },
              { longitude: { lte: maxLongitude } },
            ],
          }
        : maxLongitude > 180
          ? {
              OR: [
                { longitude: { gte: minLongitude } },
                { longitude: { lte: maxLongitude - 360 } },
              ],
            }
          : { longitude: { gte: minLongitude, lte: maxLongitude } };

    return {
      AND: [
        {
          latitude: {
            gte: Math.max(-90, latitude - latitudeDelta),
            lte: Math.min(90, latitude + latitudeDelta),
          },
        },
        longitudeFilter,
      ],
    };
  }

  private buildGeoFilter(
    latitude: number,
    longitude: number,
    radiusKm: number,
  ) {
    const lat = Number(latitude);
    const lon = Number(longitude);
    const radius = Number(radiusKm);
    return (property: GeoCoordinates) => {
      if (property.latitude == null || property.longitude == null) {
        return false;
      }

      const dLat = ((property.latitude - lat) * Math.PI) / 180;
      const dLon = ((property.longitude - lon) * Math.PI) / 180;
      const lat1 = (lat * Math.PI) / 180;
      const lat2 = (property.latitude * Math.PI) / 180;

      const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.sin(dLon / 2) *
          Math.sin(dLon / 2) *
          Math.cos(lat1) *
          Math.cos(lat2);
      const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

      return EARTH_RADIUS_KM * c <= radius;
    };
  }

  async searchInternal(dto: SearchPropertyDto, requesterRoles: string[]) {
    if (!this.isInternalSearchAuthorized(requesterRoles)) {
      throw new ForbiddenException(
        "Requester is not authorized to perform internal property search",
      );
    }

    const page = dto.page ?? 1;
    const limit = dto.limit ?? 20;
    const where = this.buildSearchWhere(dto);

    const [items, total] = await Promise.all([
      this.prisma.property.findMany({
        where,
        orderBy: this.buildOrderBy(dto),
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.property.count({ where }),
    ]);

    return { items, total, page, limit };
  }

  async create(userId: string, dto: any) {
    const pricing = normalizePropertyPricing(dto, true);
    const reference = await this.generateUniqueReference();
    const { ownerProfile, agentProfile } =
      await this.resolveCreatorProfiles(userId);
    const isVerifiedAgency = Boolean(
      agentProfile?.agencyId &&
      agentProfile.agency?.verificationStatus === VerificationStatus.VERIFIED &&
      agentProfile.agency?.partnershipStatus === PartnershipStatus.ACCEPTED,
    );

    const createData = {
      reference,
      title: dto.title,
      description: dto.description,
      buildingName: dto.buildingName,
      type: dto.type,
      transactionType: dto.transactionType,
      status: PropertyStatus.DRAFT,
      ...pricing,
      currency: dto.currency,
      pricePeriod: dto.pricePeriod,
      negotiable: dto.negotiable,
      virtualTour: dto.virtualTour,
      availableImmediately: dto.availableImmediately,
      hidePrice: dto.hidePrice,
      energyClass: dto.energyClass,
      gesClass: dto.gesClass,
      surfaceArea: dto.surfaceArea,
      landArea: dto.landArea,
      bedrooms: dto.bedrooms,
      bathrooms: dto.bathrooms,
      yearBuilt: dto.yearBuilt,
      condition: dto.condition,
      amenities: dto.amenities,
      province: dto.province,
      city: dto.city,
      commune: dto.commune,
      neighborhood: dto.neighborhood,
      avenue: dto.avenue,
      landmark: dto.landmark,
      latitude: dto.latitude,
      longitude: dto.longitude,
      exactLocationConsent: dto.exactLocationConsent,
      ownerId: ownerProfile?.id,
      agencyId: agentProfile?.agencyId,
      agentId: agentProfile?.id,
      lotId: dto.lotId,
      qualityScore: dto.qualityScore,
      duplicateOfId: dto.duplicateOfId,
      isVerified: isVerifiedAgency,
      verifiedAt: isVerifiedAgency ? new Date() : undefined,
      publishedAt: dto.publishedAt,
      withdrawnAt: dto.withdrawnAt,
      withdrawalReason: dto.withdrawalReason,
    };

    const created = await this.prisma.property.create({ data: createData });

    const shouldAutoGeocode =
      created.latitude == null &&
      created.longitude == null &&
      this.hasAddressChanged({} as any, {
        province: dto.province,
        city: dto.city,
        commune: dto.commune,
        neighborhood: dto.neighborhood,
        avenue: dto.avenue,
        landmark: dto.landmark,
      });

    if (shouldAutoGeocode) {
      await this.tryAutoGeocode(created.id, {
        avenue: dto.avenue,
        landmark: dto.landmark,
        neighborhood: dto.neighborhood,
        commune: dto.commune,
        city: dto.city,
        province: dto.province,
      });
    }

    void this.translationService?.translateProperty(
      created.id,
      created.title,
      created.description,
    );

    return created;
  }

  async createPublishedForCrm(
    agencyId: string | null,
    agentId: string,
    actorId: string,
    dto: any,
  ) {
    const pricing = normalizePropertyPricing(dto);
    const reference = await this.generateUniqueReference();
    const now = new Date();
    const created = await this.prisma.property.create({
      data: {
        reference,
        title: dto.title,
        description: dto.description,
        buildingName: dto.buildingName,
        type: dto.type,
        transactionType: dto.transactionType,
        status: PropertyStatus.PUBLISHED,
        ...pricing,
        currency: dto.currency,
        pricePeriod: dto.pricePeriod,
        negotiable: dto.negotiable,
        virtualTour: dto.virtualTour,
        availableImmediately: dto.availableImmediately,
        hidePrice: dto.hidePrice,
        energyClass: dto.energyClass,
        gesClass: dto.gesClass,
        surfaceArea: dto.surfaceArea,
        landArea: dto.landArea,
        bedrooms: dto.bedrooms,
        bathrooms: dto.bathrooms,
        yearBuilt: dto.yearBuilt,
        condition: dto.condition,
        amenities: dto.amenities ?? [],
        province: dto.province,
        city: dto.city,
        commune: dto.commune,
        neighborhood: dto.neighborhood,
        avenue: dto.avenue,
        landmark: dto.landmark,
        latitude: dto.latitude,
        longitude: dto.longitude,
        exactLocationConsent: dto.exactLocationConsent,
        agencyId: agencyId ?? null,
        agentId,
        lotId: dto.lotId,
        qualityScore: dto.qualityScore,
        duplicateOfId: dto.duplicateOfId,
        isVerified: true,
        verifiedAt: now,
        publishedAt: now,
        withdrawnAt: dto.withdrawnAt,
        withdrawalReason: dto.withdrawalReason,
      },
    });

    await this.prisma.propertyStatusHistory.create({
      data: {
        propertyId: created.id,
        fromStatus: PropertyStatus.DRAFT,
        toStatus: PropertyStatus.PUBLISHED,
        reason: "Publication directe depuis le CRM",
        changedById: actorId,
      },
    });

    if (created.latitude == null && created.longitude == null) {
      await this.tryAutoGeocode(created.id, {
        avenue: dto.avenue,
        landmark: dto.landmark,
        neighborhood: dto.neighborhood,
        commune: dto.commune,
        city: dto.city,
        province: dto.province,
      });
    }

    void this.translationService?.translateProperty(
      created.id,
      created.title,
      created.description,
    );

    return this.findProperty(created.id);
  }

  async update(
    propertyId: string,
    userId: string,
    dto: any,
    allowInternal = false,
  ) {
    const property = await this.findProperty(propertyId);
    this.authorizeUpdate(property, userId, allowInternal);

    const userProvidedCoordinates =
      dto.latitude !== undefined || dto.longitude !== undefined;

    const updateData: any = {};
    const allowedFields = [
      "title",
      "description",
      "buildingName",
      "type",
      "transactionType",
      "price",
      "currency",
      "pricePeriod",
      "negotiable",
      "virtualTour",
      "availableImmediately",
      "hidePrice",
      "energyClass",
      "gesClass",
      "surfaceArea",
      "landArea",
      "bedrooms",
      "bathrooms",
      "yearBuilt",
      "condition",
      "amenities",
      "province",
      "city",
      "commune",
      "neighborhood",
      "avenue",
      "landmark",
      "latitude",
      "longitude",
      "exactLocationConsent",
      "agencyId",
      "agentId",
      "lotId",
      "qualityScore",
      "duplicateOfId",
      "publishedAt",
      "withdrawnAt",
      "withdrawalReason",
    ] as const;

    for (const key of allowedFields) {
      if (dto[key] !== undefined) {
        updateData[key] = dto[key];
      }
    }

    const oldPrice = property.price?.toString
      ? property.price.toString()
      : property.price;
    const pricingFields = ["price", "priceType", "priceMin", "priceMax"] as const;
    const hasPricingUpdate = pricingFields.some((key) => dto[key] !== undefined);
    let priceChanged = false;
    if (hasPricingUpdate) {
      const pricing = normalizePropertyPricing(
        { ...property, ...Object.fromEntries(pricingFields.filter((key) => dto[key] !== undefined).map((key) => [key, dto[key]])) },
        property.status === PropertyStatus.DRAFT || property.status === PropertyStatus.CORRECTION_REQUESTED,
      );
      priceChanged = String(pricing.price) !== String(oldPrice) ||
        pricing.priceType !== (property.priceType ?? "FIXED") ||
        String(pricing.priceMin) !== String(property.priceMin ?? null) ||
        String(pricing.priceMax) !== String(property.priceMax ?? null);
      updateData.price = pricing.price;
      if (dto.priceType !== undefined || dto.priceMin !== undefined || dto.priceMax !== undefined || property.priceType === "RANGE") {
        Object.assign(updateData, pricing);
      }
    }
    const addressChangedByPayload = SENSITIVE_ADDRESS_FIELDS.some(
      (field) => dto[field] !== undefined && dto[field] !== property[field],
    );

    const statusNeedsRevalidation =
      !allowInternal &&
      (property.status === PropertyStatus.APPROVED ||
        property.status === PropertyStatus.PUBLISHED) &&
      (priceChanged || addressChangedByPayload);

    if (statusNeedsRevalidation) {
      updateData.status = PropertyStatus.UNDER_REVIEW;
    }

    const updated = await this.prisma.property.update({
      where: { id: propertyId },
      data: updateData,
    });

    if (dto.title !== undefined || dto.description !== undefined) {
      void this.translationService?.translateProperty(
        updated.id,
        updated.title,
        updated.description,
      );
    }

    if (
      addressChangedByPayload &&
      !userProvidedCoordinates &&
      updated.latitude == null &&
      updated.longitude == null
    ) {
      await this.tryAutoGeocode(propertyId, {
        avenue: dto.avenue ?? property.avenue,
        landmark: dto.landmark ?? property.landmark,
        neighborhood: dto.neighborhood ?? property.neighborhood,
        commune: dto.commune ?? property.commune,
        city: dto.city ?? property.city,
        province: dto.province ?? property.province,
      });
    }

    if (priceChanged) {
      await this.prisma.propertyPriceHistory.create({
        data: {
          propertyId,
          price: updateData.price,
          currency: dto.currency ?? property.currency,
          changedById: userId,
        },
      });
    }

    if (statusNeedsRevalidation) {
      await this.prisma.propertyStatusHistory.create({
        data: {
          propertyId,
          fromStatus: property.status,
          toStatus: PropertyStatus.UNDER_REVIEW,
          reason: "Revalidation after price or address change",
          changedById: userId,
        },
      });
    }

    return updated;
  }

  async updateForCrm(propertyId: string, actorId: string, dto: any) {
    return this.update(propertyId, actorId, dto, true);
  }

  async geocodeProperty(
    propertyId: string,
    userId: string,
    requesterRoles: string[] = [],
  ) {
    const property = await this.findProperty(propertyId);
    const hasAdminPermission = requesterRoles.some((role) =>
      ["ADMIN", "AGENT"].includes(String(role)),
    );
    const hasOwnershipPermission = canManageProperty(property, userId);

    if (!hasOwnershipPermission && !hasAdminPermission) {
      throw new ForbiddenException(
        "Only the property owner, assigned agent, or an admin can trigger geocoding",
      );
    }

    const geocode = await this.geocodingService.geocode({
      avenue: property.avenue,
      landmark: property.landmark,
      neighborhood: property.neighborhood,
      commune: property.commune,
      city: property.city,
      province: property.province,
    });

    if (!geocode) {
      return {
        id: property.id,
        latitude: property.latitude,
        longitude: property.longitude,
        geocoded: false,
      };
    }

    const updated = await this.prisma.property.update({
      where: { id: propertyId },
      data: {
        latitude: geocode.latitude,
        longitude: geocode.longitude,
      },
    });

    return {
      id: updated.id,
      latitude: updated.latitude,
      longitude: updated.longitude,
      geocoded: true,
    };
  }

  async changeStatus(
    propertyId: string,
    actorId: string,
    dto: { status: PropertyStatus; reason?: string },
  ) {
    const property = await this.findProperty(propertyId);

    if (
      property.status === PropertyStatus.SOLD_RENTED &&
      dto.status === PropertyStatus.PUBLISHED
    ) {
      throw new BadRequestException(
        "Cannot transition from SOLD_RENTED to PUBLISHED (RG-006)",
      );
    }

    const allowed = TRANSITIONS[property.status] || [];
    if (!allowed.includes(dto.status)) {
      throw new BadRequestException(
        `Transition from ${property.status} to ${dto.status} is not allowed`,
      );
    }

    if (property.priceType === "RANGE" &&
        (dto.status === PropertyStatus.APPROVED || dto.status === PropertyStatus.PUBLISHED)) {
      normalizePropertyPricing(property);
    }

    const verificationData =
      dto.status === PropertyStatus.APPROVED
        ? { isVerified: true, verifiedAt: new Date() }
        : dto.status === PropertyStatus.PUBLISHED
          ? { isVerified: true, publishedAt: new Date() }
          : dto.status === PropertyStatus.CORRECTION_REQUESTED ||
              dto.status === PropertyStatus.REJECTED
            ? { isVerified: false, verifiedAt: null, publishedAt: null }
            : {};
    const updated = await this.prisma.property.update({
      where: { id: propertyId },
      data: { status: dto.status, ...verificationData },
    });

    await this.prisma.propertyStatusHistory.create({
      data: {
        propertyId,
        fromStatus: property.status,
        toStatus: dto.status,
        reason: dto.reason,
        changedById: actorId,
      },
    });

    if (dto.status === PropertyStatus.APPROVED && property.owner?.userId) {
      await this.prisma.$transaction([
        this.prisma.userRoleAssignment.upsert({
          where: {
            userId_role: {
              userId: property.owner.userId,
              role: ExternalRole.OWNER,
            },
          },
          update: {},
          create: { userId: property.owner.userId, role: ExternalRole.OWNER },
        }),
        this.prisma.ownerProfile.update({
          where: { userId: property.owner.userId },
          data: { verificationStatus: VerificationStatus.VERIFIED },
        }),
        this.prisma.user.update({
          where: { id: property.owner.userId },
          data: { status: UserStatus.ACTIVE },
        }),
      ]);
    }

    return updated;
  }

  async submitForVerification(propertyId: string, userId: string) {
    const property = await this.findProperty(propertyId);
    this.authorizeUpdate(property, userId);

    if (property.status === PropertyStatus.PENDING_VERIFICATION) {
      return withoutAccessRelations(property);
    }

    if (
      property.status !== PropertyStatus.DRAFT &&
      property.status !== PropertyStatus.CORRECTION_REQUESTED
    ) {
      throw new BadRequestException(
        `Only a DRAFT or CORRECTION_REQUESTED property can be submitted for verification; current status is ${property.status}`,
      );
    }

    const missingFields = [
      (!property.title?.trim() ||
        property.title.trim() === "Brouillon immobilier") &&
        "un titre",
      (!property.description?.trim() ||
        property.description.trim().length < 20) &&
        "une description d'au moins 20 caracteres",
      (property.price == null || Number(property.price) <= 1) &&
        "un prix valide",
      !property.city?.trim() && "une ville",
      !property.commune?.trim() && "une commune",
      !property.neighborhood?.trim() && "un quartier",
      (!property.surfaceArea || Number(property.surfaceArea) <= 0) &&
        "une surface",
      !property.media?.some((item) => item.type === "PHOTO") &&
        "au moins une photo",
    ].filter((field): field is string => Boolean(field));

    if (missingFields.length > 0) {
      throw new BadRequestException(
        `Annonce incomplete : ajoutez ${missingFields.join(", ")}.`,
      );
    }

    if (property.priceType === "RANGE") normalizePropertyPricing(property);

    if (!property.submissionAuthorization?.declarationAccepted) {
      throw new BadRequestException(
        "Une autorisation de commercialisation acceptee est obligatoire avant l'envoi.",
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.property.update({
        where: { id: propertyId },
        data: {
          status: PropertyStatus.PENDING_VERIFICATION,
          isVerified: false,
          verifiedAt: null,
          publishedAt: null,
        },
      });

      await tx.propertyStatusHistory.create({
        data: {
          propertyId,
          fromStatus: property.status,
          toStatus: PropertyStatus.PENDING_VERIFICATION,
          reason:
            property.status === PropertyStatus.CORRECTION_REQUESTED
              ? "Corrections submitted for verification"
              : "Submitted by owner for verification",
          changedById: userId,
        },
      });

      return updated;
    });
  }

  async getSubmissionAuthorization(propertyId: string, userId: string) {
    const property = await this.findProperty(propertyId);
    this.authorizeUpdate(property, userId);
    return this.prisma.propertySubmissionAuthorization.findUnique({
      where: { propertyId },
    });
  }

  async saveSubmissionAuthorization(
    propertyId: string,
    userId: string,
    dto: PropertySubmissionAuthorizationDto,
  ) {
    const property = await this.findProperty(propertyId);
    this.authorizeUpdate(property, userId);

    if (
      property.status !== PropertyStatus.DRAFT &&
      property.status !== PropertyStatus.CORRECTION_REQUESTED
    ) {
      throw new BadRequestException(
        "L'autorisation ne peut etre modifiee que pour un brouillon ou une annonce a corriger.",
      );
    }

    const acceptedAt = new Date();
    const saved = await this.prisma.propertySubmissionAuthorization.upsert({
      where: { propertyId },
      create: {
        propertyId,
        submittedById: userId,
        ...dto,
        declarationVersion: "2026-10-19",
        acceptedAt,
      },
      update: {
        submittedById: userId,
        ...dto,
        declarationVersion: "2026-10-19",
        acceptedAt,
      },
    });

    await this.prisma.property.update({
      where: { id: propertyId },
      data: {
        exactLocationConsent: dto.addressVisibility === "FULL_ADDRESS",
      },
    });

    return saved;
  }

  async withdraw(propertyId: string, userId: string, reason: string) {
    const property = await this.findProperty(propertyId);
    if (property.owner?.userId !== userId) {
      throw new ForbiddenException("Only the owner can withdraw the property");
    }

    const updated = await this.prisma.property.update({
      where: { id: propertyId },
      data: { status: PropertyStatus.ARCHIVED },
    });

    await this.prisma.propertyStatusHistory.create({
      data: {
        propertyId,
        fromStatus: property.status,
        toStatus: PropertyStatus.ARCHIVED,
        reason,
        changedById: userId,
      },
    });

    return updated;
  }
}
