import { getTrustedOrigins } from "../src/config/trusted-origins";

describe("getTrustedOrigins", () => {
  it("includes configured origins and local development origins outside production", () => {
    const origins = getTrustedOrigins(
      "development",
      "https://www.example.com/",
      undefined,
      "https://admin.example.com, https://preview.example.com/",
    );

    expect(origins.has("https://www.example.com")).toBe(true);
    expect(origins.has("https://admin.example.com")).toBe(true);
    expect(origins.has("https://preview.example.com")).toBe(true);
    expect(origins.has("http://127.0.0.1:5173")).toBe(true);
  });

  it("does not include local development origins in production", () => {
    const origins = getTrustedOrigins("production");

    expect(origins.has("http://127.0.0.1:5173")).toBe(false);
  });
});
