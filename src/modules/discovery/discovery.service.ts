import { BadRequestException, Injectable } from '@nestjs/common';
import { CampaignType, LotStatus, PartnershipStatus, PropertyStatus, VerificationStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { toPublicProperty } from '../properties/property-access';
import { DiscoveryLocationLevel } from './dto/discovery-locations.dto';

const DEFAULT_LIMIT = 8;
const MAX_LIMIT = 20;

@Injectable()
export class DiscoveryService {
  constructor(private readonly prisma: PrismaService) {}

  private normalizeLimit(limit?: number) {
    const parsed = Number(limit ?? DEFAULT_LIMIT);
    if (!Number.isFinite(parsed) || parsed < 1) {
      return DEFAULT_LIMIT;
    }
    return Math.min(parsed, MAX_LIMIT);
  }

  private normalizeDistinctValues(values: Array<string | null | undefined>) {
    return [...new Set(values.filter((value): value is string => typeof value === 'string' && value.trim().length > 0).map((value) => value.trim()))].sort((a, b) => a.localeCompare(b));
  }

  async getProvinces() {
    const rows = await this.prisma.property.findMany({
      where: {
        status: PropertyStatus.PUBLISHED,
        province: { not: null },
      },
      select: { province: true },
      orderBy: { province: 'asc' },
    });

    return this.normalizeDistinctValues(rows.map((row) => row.province));
  }

  async getCities(province?: string) {
    const rows = await this.prisma.property.findMany({
      where: {
        status: PropertyStatus.PUBLISHED,
        city: { not: null },
        ...(province ? { province } : {}),
      },
      select: { city: true, province: true },
      orderBy: { city: 'asc' },
    });

    return this.normalizeDistinctValues(rows.map((row) => row.city));
  }

  async getCommunes(city?: string) {
    const rows = await this.prisma.property.findMany({
      where: {
        status: PropertyStatus.PUBLISHED,
        commune: { not: null },
        ...(city ? { city } : {}),
      },
      select: { commune: true, city: true },
      orderBy: { commune: 'asc' },
    });

    return this.normalizeDistinctValues(rows.map((row) => row.commune));
  }

  async getNeighborhoods(commune?: string) {
    const rows = await this.prisma.property.findMany({
      where: {
        status: PropertyStatus.PUBLISHED,
        neighborhood: { not: null },
        ...(commune ? { commune } : {}),
      },
      select: { neighborhood: true, commune: true },
      orderBy: { neighborhood: 'asc' },
    });

    return this.normalizeDistinctValues(rows.map((row) => row.neighborhood));
  }

  async getLocations(level: DiscoveryLocationLevel, parent?: string) {
    switch (level) {
      case DiscoveryLocationLevel.PROVINCE:
        return this.getProvinces();
      case DiscoveryLocationLevel.CITY:
        return this.getCities(parent);
      case DiscoveryLocationLevel.COMMUNE:
        return this.getCommunes(parent);
      case DiscoveryLocationLevel.NEIGHBORHOOD:
        return this.getNeighborhoods(parent);
      default:
        throw new BadRequestException('Invalid location level');
    }
  }

  async getHomepage(limit?: number) {
    const safeLimit = this.normalizeLimit(limit);
    const now = new Date();

    const [featured, newest, verified, neighborhoods, agencies, newPrograms] = await Promise.all([
      this.prisma.property.findMany({
        where: {
          status: PropertyStatus.PUBLISHED,
          campaigns: {
            some: {
              type: CampaignType.FEATURED,
              endDate: { gte: now },
            },
          },
        },
        orderBy: [{ publishedAt: 'desc' }, { createdAt: 'desc' }],
        take: safeLimit,
        include: {
          campaigns: true,
        },
      }),
      this.prisma.property.findMany({
        where: { status: PropertyStatus.PUBLISHED },
        orderBy: [{ publishedAt: 'desc' }, { createdAt: 'desc' }],
        take: safeLimit,
      }),
      this.prisma.property.findMany({
        where: {
          status: PropertyStatus.PUBLISHED,
          isVerified: true,
        },
        orderBy: [{ verifiedAt: 'desc' }, { publishedAt: 'desc' }],
        take: safeLimit,
      }),
      (async () => {
        const rows = await Promise.resolve(
          this.prisma.property.groupBy({
            by: ['commune'],
            where: {
              status: PropertyStatus.PUBLISHED,
              commune: { not: null },
            },
            _count: {
              commune: true,
            } as any,
            orderBy: {
              commune: 'asc',
            },
          }),
        );

        return (Array.isArray(rows) ? rows : [])
          .map((row: any) => ({
            commune: row.commune,
            count: Number(row._count?.commune ?? row._count?._all ?? 0),
          }))
          .sort((a, b) => b.count - a.count)
          .slice(0, safeLimit);
      })(),
      this.prisma.agency.findMany({
        where: {
          verificationStatus: VerificationStatus.VERIFIED,
          partnershipStatus: PartnershipStatus.ACCEPTED,
        },
        orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }],
        take: safeLimit,
      }),
      this.prisma.program.findMany({
        where: {
          buildings: {
            some: {
              lots: {
                some: {
                  status: LotStatus.AVAILABLE,
                },
              },
            },
          },
        },
        orderBy: [{ createdAt: 'desc' }],
        take: safeLimit,
      }),
    ]);

    return {
      featured: featured.map(toPublicProperty),
      newest: newest.map(toPublicProperty),
      verified: verified.map(toPublicProperty),
      neighborhoods,
      agencies,
      newPrograms,
    };
  }
}
