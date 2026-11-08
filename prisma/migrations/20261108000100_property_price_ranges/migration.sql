CREATE TYPE "PropertyPriceType" AS ENUM ('FIXED', 'RANGE');

ALTER TABLE "Property"
  ADD COLUMN "priceType" "PropertyPriceType" NOT NULL DEFAULT 'FIXED',
  ADD COLUMN "priceMin" DECIMAL(14,2),
  ADD COLUMN "priceMax" DECIMAL(14,2);

ALTER TABLE "Property" ADD CONSTRAINT "Property_price_range_check" CHECK (
  ("priceMin" IS NULL OR "priceMin" > 0) AND
  ("priceMax" IS NULL OR "priceMax" > 0) AND
  ("priceMin" IS NULL OR "priceMax" IS NULL OR "priceMax" >= "priceMin") AND
  ("priceType" = 'RANGE' OR ("priceMin" IS NULL AND "priceMax" IS NULL))
);
