import { FavoritesService } from "../src/modules/properties/favorites.service";

describe("FavoritesService", () => {
  let service: FavoritesService;
  let prisma: any;

  beforeEach(() => {
    prisma = {
      favorite: {
        findUnique: jest.fn(),
        create: jest.fn(),
        delete: jest.fn(),
        findMany: jest.fn(),
      },
    };
    service = new FavoritesService(prisma);
  });

  it("creates a favorite when none exists and removes it on second call", async () => {
    prisma.favorite.findUnique.mockResolvedValueOnce(null);
    prisma.favorite.create.mockResolvedValueOnce({
      id: "fav-1",
      userId: "user-1",
      propertyId: "prop-1",
    });

    const createResult = await service.toggleFavorite("user-1", "prop-1");

    expect(prisma.favorite.create).toHaveBeenCalledWith({
      data: { userId: "user-1", propertyId: "prop-1" },
      include: { property: true },
    });
    expect(createResult).toEqual({
      added: true,
      favorite: { id: "fav-1", userId: "user-1", propertyId: "prop-1" },
    });

    prisma.favorite.findUnique.mockResolvedValueOnce({
      id: "fav-1",
      userId: "user-1",
      propertyId: "prop-1",
    });
    prisma.favorite.delete.mockResolvedValueOnce({ id: "fav-1" });

    const deleteResult = await service.toggleFavorite("user-1", "prop-1");

    expect(prisma.favorite.delete).toHaveBeenCalledWith({
      where: { id: "fav-1" },
    });
    expect(deleteResult).toEqual({ removed: true });
  });

  it("returns only favorites for the current user", async () => {
    prisma.favorite.findMany.mockResolvedValueOnce([
      {
        id: "fav-1",
        userId: "user-1",
        propertyId: "prop-1",
        property: { id: "prop-1" },
      },
    ]);

    const favorites = await service.findFavoritesForUser("user-1");

    expect(prisma.favorite.findMany).toHaveBeenCalledWith({
      where: { userId: "user-1" },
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
    expect(favorites).toEqual([
      {
        id: "fav-1",
        userId: "user-1",
        propertyId: "prop-1",
        property: { id: "prop-1" },
      },
    ]);
  });
});
