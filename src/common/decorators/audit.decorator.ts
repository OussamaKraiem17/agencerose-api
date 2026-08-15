import { SetMetadata } from "@nestjs/common";

export const AUDIT_KEY = "audit";

export type AuditMetadata = {
  entityType: string;
  internalOnly?: boolean;
};

export const Audit = (
  entityType = "Unknown",
  options: Omit<AuditMetadata, "entityType"> = {},
) => SetMetadata(AUDIT_KEY, { entityType, ...options });
