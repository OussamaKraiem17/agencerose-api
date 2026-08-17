export const RATE_LIMITS = {
  global: { ttl: 60_000, limit: 120 },
  auth: { ttl: 60_000, limit: 10 },
  refresh: { ttl: 60_000, limit: 60 },
  publicLead: { ttl: 60_000, limit: 8 },
} as const;
