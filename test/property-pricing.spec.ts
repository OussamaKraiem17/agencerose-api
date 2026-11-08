import { BadRequestException } from "@nestjs/common";
import { PropertyPriceType } from "@prisma/client";
import {
  normalizePropertyPricing,
  redactPublicPrice,
} from "../src/modules/properties/property-pricing";
import { toPublicProperty } from "../src/modules/properties/property-access";
import { PropertiesService } from "../src/modules/properties/properties.service";
import { FavoritesService } from "../src/modules/properties/favorites.service";
import { DiscoveryService } from "../src/modules/discovery/discovery.service";
import { UsersService } from "../src/modules/users/users.service";

const range = {
  price: 400000,
  priceType: PropertyPriceType.RANGE,
  priceMin: 400000,
  priceMax: 500000,
};

describe("property pricing", () => {
  it("keeps existing listings fixed and clears range limits when switching to fixed", () => {
    expect(normalizePropertyPricing({ price: 400000 })).toEqual({
      price: 400000,
      priceType: "FIXED",
      priceMin: null,
      priceMax: null,
    });
    expect(
      normalizePropertyPricing({
        ...range,
        priceType: PropertyPriceType.FIXED,
      }),
    ).toEqual({
      price: 400000,
      priceType: "FIXED",
      priceMin: null,
      priceMax: null,
    });
  });

  it("validates ranges, including partial drafts and equal endpoints", () => {
    expect(normalizePropertyPricing({ ...range, price: 1 })).toEqual(range);
    expect(
      normalizePropertyPricing({ ...range, priceMax: 400000 }).priceMax,
    ).toBe(400000);
    expect(
      normalizePropertyPricing({ priceType: PropertyPriceType.RANGE }, true)
        .priceMin,
    ).toBeNull();
    expect(() =>
      normalizePropertyPricing({ ...range, priceMin: null }),
    ).toThrow(BadRequestException);
    expect(() =>
      normalizePropertyPricing({ ...range, priceMax: 399999 }),
    ).toThrow(BadRequestException);
    expect(() => normalizePropertyPricing({ ...range, priceMax: -1 })).toThrow(
      BadRequestException,
    );
  });

  it("removes all public amounts for hidden ranges without changing stored values", () => {
    const property = { ...range, hidePrice: true };
    expect(toPublicProperty(property)).toMatchObject({
      price: null,
      priceMin: null,
      priceMax: null,
    });
    expect(property.priceMin).toBe(400000);
    expect(
      redactPublicPrice({ price: 400000, hidePrice: true }).price,
    ).toBeNull();
    expect(toPublicProperty({ ...range, hidePrice: false })).toMatchObject(
      range,
    );
  });

  it("lets the owner edit a hidden price while withholding it from visitors", async () => {
    const property = {
      id: "property",
      ...range,
      hidePrice: true,
      status: "PUBLISHED",
      owner: { userId: "owner" },
      agent: null,
      agency: null,
    };
    const service = new PropertiesService({
      property: { findUnique: jest.fn().mockResolvedValue(property) },
    } as any);
    expect(await service.findAccessibleById("property", "owner")).toMatchObject(
      range,
    );
    expect(
      await service.findAccessibleById("property", "visitor"),
    ).toMatchObject({ price: null, priceMin: null, priceMax: null });
  });

  it("saves range edits and revalidates a published listing when only the maximum changes", async () => {
    const property = {
      id: "property",
      ...range,
      hidePrice: false,
      status: "PUBLISHED",
      owner: { userId: "owner" },
      agent: null,
      agency: null,
    };
    const prisma = {
      property: {
        findUnique: jest.fn().mockResolvedValue(property),
        update: jest
          .fn()
          .mockImplementation(({ data }) =>
            Promise.resolve({ ...property, ...data }),
          ),
      },
      propertyPriceHistory: { create: jest.fn() },
      propertyStatusHistory: { create: jest.fn() },
    };
    const service = new PropertiesService(prisma as any);
    expect(
      await service.update("property", "owner", { priceMax: 600000 }),
    ).toMatchObject({
      priceMin: 400000,
      priceMax: 600000,
      status: "UNDER_REVIEW",
    });
    expect(prisma.propertyStatusHistory.create).toHaveBeenCalled();
    await expect(
      service.update("property", "owner", { priceMax: 300000 }),
    ).rejects.toThrow(BadRequestException);
  });

  it("redacts hidden prices from favorites and homepage collections", async () => {
    const property = { id: "property", ...range, hidePrice: true };
    const favorites = new FavoritesService({
      favorite: {
        findMany: jest.fn().mockResolvedValue([{ id: "favorite", property }]),
      },
    } as any);
    expect(
      (await favorites.findFavoritesForUser("visitor"))[0].property.priceMax,
    ).toBeNull();
    const discovery = new DiscoveryService({
      property: {
        findMany: jest.fn().mockResolvedValue([property]),
        groupBy: jest.fn().mockResolvedValue([]),
      },
      agency: { findMany: jest.fn().mockResolvedValue([]) },
      program: { findMany: jest.fn().mockResolvedValue([]) },
    } as any);
    const homepage = await discovery.getHomepage();
    for (const items of [
      homepage.featured,
      homepage.newest,
      homepage.verified,
    ]) {
      expect(items[0]).toMatchObject({
        price: null,
        priceMin: null,
        priceMax: null,
      });
    }
  });

  it("does not approve incomplete ranges", async () => {
    const prisma = {
      property: {
        findUnique: jest
          .fn()
          .mockResolvedValue({
            ...range,
            priceMax: null,
            status: "UNDER_REVIEW",
          }),
        update: jest.fn(),
      },
    };
    const service = new PropertiesService(prisma as any);
    await expect(
      service.changeStatus("property", "moderator", { status: "APPROVED" }),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.property.update).not.toHaveBeenCalled();
  });

  it("does not expose hidden property prices through a visitor's personal data export", async () => {
    const property = { id: "property", ...range, hidePrice: true };
    const service = new UsersService({
      user: {
        findUnique: jest.fn().mockResolvedValue({
          id: "visitor",
          passwordHash: "private",
          favorites: [{ property }],
          appointments: [{ property }],
        }),
      },
    } as any);
    const exported = await service.exportPersonalData("visitor");
    expect(exported.user.favorites[0].property.price).toBeNull();
    expect(exported.user.appointments[0].property.priceMax).toBeNull();
  });
});
