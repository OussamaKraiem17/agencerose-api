import { BadRequestException } from "@nestjs/common";
import { PropertyPriceType } from "@prisma/client";

type Amount = number | string | { toString(): string } | null;
type Pricing = {
  price?: Amount;
  priceType?: PropertyPriceType;
  priceMin?: Amount;
  priceMax?: Amount;
};

export function normalizePropertyPricing(
  input: Pricing,
  allowIncomplete = false,
) {
  const priceType = input.priceType ?? PropertyPriceType.FIXED;
  if (!Object.values(PropertyPriceType).includes(priceType)) {
    throw new BadRequestException("Invalid price type");
  }
  const amount = (value: Amount | undefined) => {
    if (value == null) return null;
    const number = Number(value);
    if (!Number.isFinite(number) || number <= 0 || number >= 1e12) {
      throw new BadRequestException(
        "Prices must be positive amounts below 1,000,000,000,000",
      );
    }
    return number;
  };

  if (priceType === PropertyPriceType.FIXED) {
    const price = amount(input.price);
    if (price == null)
      throw new BadRequestException("A fixed price is required");
    return { priceType, price, priceMin: null, priceMax: null };
  }

  const priceMin = amount(input.priceMin);
  const priceMax = amount(input.priceMax);
  if (!allowIncomplete && (priceMin == null || priceMax == null)) {
    throw new BadRequestException(
      "Both minimum and maximum prices are required",
    );
  }
  if (priceMin != null && priceMax != null && priceMax < priceMin) {
    throw new BadRequestException(
      "Maximum price must be greater than or equal to minimum price",
    );
  }
  // Keep the legacy price column as the lower bound for internal reports and sorting.
  return { priceType, price: priceMin ?? 1, priceMin, priceMax };
}

export function redactPublicPrice<
  T extends Record<string, any> | null | undefined,
>(property: T): T {
  if (!property?.hidePrice) return property;
  return { ...property, price: null, priceMin: null, priceMax: null } as T;
}

export function redactRelatedPropertyPrice<
  T extends { property?: Record<string, any> | null },
>(record: T): T {
  if (!record?.property?.hidePrice) return record;
  return { ...record, property: redactPublicPrice(record.property) };
}
