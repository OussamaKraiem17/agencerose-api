import "reflect-metadata";
import { validate } from "class-validator";
import {
  SearchPropertyDto,
  SearchPublicPropertyDto,
} from "../src/modules/properties/dto/search-property.dto";

describe("SearchPropertyDto", () => {
  it("defaults page to 1 when omitted", async () => {
    const dto = Object.assign(new SearchPropertyDto(), {
      limit: 20,
    });

    const errors = await validate(dto);
    expect(errors).toHaveLength(0);
    expect(dto.page).toBe(1);
  });

  it("rejects a limit greater than 100", async () => {
    const dto = Object.assign(new SearchPropertyDto(), {
      page: 1,
      limit: 101,
    });

    const errors = await validate(dto);
    expect(errors.some((error) => error.property === "limit")).toBe(true);
  });

  it("accepts limit equal to 100", async () => {
    const dto = Object.assign(new SearchPropertyDto(), {
      page: 2,
      limit: 100,
    });

    const errors = await validate(dto);
    expect(errors).toHaveLength(0);
  });

  it("accepts multiple property and transaction filters", async () => {
    const dto = Object.assign(new SearchPropertyDto(), {
      types: ["HOUSE", "VILLA"],
      transactionTypes: ["RENTAL_LONG", "RENTAL_SHORT"],
    });

    const errors = await validate(dto);
    expect(errors).toHaveLength(0);
  });

  it("rejects status on the public search DTO", async () => {
    const dto = Object.assign(new SearchPublicPropertyDto(), {
      status: "DRAFT",
    });

    const errors = await validate(dto, {
      whitelist: true,
      forbidNonWhitelisted: true,
    });

    expect(errors.some((error) => error.property === "status")).toBe(true);
  });

  it("accepts status on the internal search DTO", async () => {
    const dto = Object.assign(new SearchPropertyDto(), {
      status: "DRAFT",
    });

    const errors = await validate(dto, {
      whitelist: true,
      forbidNonWhitelisted: true,
    });

    expect(errors).toHaveLength(0);
  });
});
