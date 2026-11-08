import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { redactRelatedPropertyPrice } from "./property-pricing";

@Injectable()
export class FavoritesService {
  constructor(private readonly prisma: PrismaService) {}

  async toggleFavorite(userId: string, propertyId: string) {
    const existing = await this.prisma.favorite.findUnique({
      where: { userId_propertyId: { userId, propertyId } },
    });

    if (existing) {
      await this.prisma.favorite.delete({ where: { id: existing.id } });
      return { removed: true };
    }

    const favorite = await this.prisma.favorite.create({
      data: {
        userId,
        propertyId,
      },
      include: {
        property: true,
      },
    });

    return { added: true, favorite: redactRelatedPropertyPrice(favorite) };
  }

  async findFavoritesForUser(userId: string) {
    const favorites = await this.prisma.favorite.findMany({
      where: { userId },
      include: {
        property: {
          include: {
            media: { orderBy: { order: "asc" } },
            agency: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });
    return favorites.map(redactRelatedPropertyPrice);
  }
}
