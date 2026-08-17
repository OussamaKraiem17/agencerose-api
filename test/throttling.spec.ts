import { RATE_LIMITS } from "../src/config/rate-limit";
import { getTrustedProxyCidrs } from "../src/config/trusted-proxy";
import { AuthController } from "../src/modules/auth/auth.controller";
import { CrmController } from "../src/modules/crm/crm.controller";

const limitMetadata = (handler: (...args: never[]) => unknown) =>
  Reflect.getMetadata("THROTTLER:LIMITdefault", handler);
const ttlMetadata = (handler: (...args: never[]) => unknown) =>
  Reflect.getMetadata("THROTTLER:TTLdefault", handler);

describe("Rate limiting configuration", () => {
  it.each(["register", "login"] as const)(
    "applies the strict auth policy to AuthController.%s",
    (method) => {
      const handler = AuthController.prototype[method];

      expect(limitMetadata(handler)).toBe(RATE_LIMITS.auth.limit);
      expect(ttlMetadata(handler)).toBe(RATE_LIMITS.auth.ttl);
    },
  );

  it("uses a separate session-restoration policy for AuthController.refresh", () => {
    const handler = AuthController.prototype.refresh;

    expect(limitMetadata(handler)).toBe(RATE_LIMITS.refresh.limit);
    expect(ttlMetadata(handler)).toBe(RATE_LIMITS.refresh.ttl);
  });

  it("applies the public lead policy to CrmController.createPublic", () => {
    const handler = CrmController.prototype.createPublic;

    expect(limitMetadata(handler)).toBe(RATE_LIMITS.publicLead.limit);
    expect(ttlMetadata(handler)).toBe(RATE_LIMITS.publicLead.ttl);
  });

  it("keeps proxy trust disabled unless explicit addresses are configured", () => {
    expect(getTrustedProxyCidrs()).toBe(false);
    expect(getTrustedProxyCidrs(" 10.0.0.0/8, 127.0.0.1 ")).toEqual([
      "10.0.0.0/8",
      "127.0.0.1",
    ]);
  });

  it.each(["true", "1", "*", "all"])(
    "rejects the unsafe trust proxy value %s",
    (value) => {
      expect(() => getTrustedProxyCidrs(value)).toThrow(
        "TRUSTED_PROXY_CIDRS must contain explicit proxy IP addresses or CIDRs",
      );
    },
  );
});
