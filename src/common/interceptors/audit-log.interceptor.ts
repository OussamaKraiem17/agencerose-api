import {
  CallHandler,
  ExecutionContext,
  Injectable,
  Logger,
  NestInterceptor,
} from "@nestjs/common";
import { mergeMap, Observable } from "rxjs";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { AUDIT_KEY, AuditMetadata } from "../decorators/audit.decorator";

@Injectable()
export class AuditLogInterceptor implements NestInterceptor {
  private readonly logger = new Logger(AuditLogInterceptor.name);

  constructor(private readonly prisma: PrismaService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const req = context.switchToHttp().getRequest();
    const auditMetadata = this.getAuditMetadata(context);

    if (
      !auditMetadata ||
      !this.shouldAudit(req.method) ||
      (auditMetadata.internalOnly && !req.user?.internalRole)
    ) {
      return next.handle();
    }

    const before = this.sanitize(
      req.body && Object.keys(req.body).length > 0
        ? req.body
        : (req.params ?? {}),
    );

    return next.handle().pipe(
      mergeMap(async (response) => {
        const entityId = req.params?.id ?? response?.id ?? req.body?.id ?? null;

        try {
          await this.prisma.auditLog.create({
            data: {
              actorId: req.user?.userId ?? req.user?.sub ?? req.user?.id ?? null,
              action: this.actionName(req),
              entityType: auditMetadata.entityType,
              entityId: String(entityId ?? ""),
              before,
              after: this.sanitize(response ?? null),
              ipAddress: this.sanitize(req.ip ?? req.headers?.["x-forwarded-for"] ?? null),
            },
          });
        } catch (error) {
          // Auditing must not turn a successful business operation into a 500.
          const message = error instanceof Error ? error.message : String(error);
          this.logger.error(`Unable to persist audit log for ${this.actionName(req)}: ${message}`);
        }

        return response;
      }),
    );
  }

  private shouldAudit(method: string): boolean {
    return ["POST", "PATCH", "PUT", "DELETE"].includes(
      (method ?? "").toUpperCase(),
    );
  }

  private actionName(req: any): string {
    const method = req.method?.toUpperCase() ?? "UNKNOWN";
    const path = req.route?.path ?? req.originalUrl?.split("?")[0];
    return path ? `${method} ${path}` : method;
  }

  private sanitize(value: any, seen = new WeakSet<object>()): any {
    if (value === undefined || value === null) return value ?? null;
    if (typeof value === "bigint") return value.toString();
    if (typeof value !== "object") {
      return typeof value === "function" || typeof value === "symbol"
        ? undefined
        : value;
    }
    if (value instanceof Date) return value.toISOString();
    if (Prisma.Decimal.isDecimal(value)) return value.toString();
    if (seen.has(value)) return "[Circular]";
    seen.add(value);

    const sensitive = new Set([
      "password",
      "passwordHash",
      "token",
      "accessToken",
      "refreshToken",
      "authorization",
    ]);
    if (Array.isArray(value)) {
      const result = value
        .map((entry) => this.sanitize(entry, seen))
        .filter((entry) => entry !== undefined);
      seen.delete(value);
      return result;
    }

    const result: Record<string, any> = {};
    for (const [key, entry] of Object.entries(value)) {
      if (sensitive.has(key)) continue;
      const sanitized = this.sanitize(entry, seen);
      if (sanitized !== undefined) result[key] = sanitized;
    }
    seen.delete(value);
    return result;
  }

  private getAuditMetadata(context: ExecutionContext): AuditMetadata | null {
    const handler = context.getHandler();
    const classMetadata = Reflect.getMetadata(AUDIT_KEY, context.getClass());
    const methodMetadata = Reflect.getMetadata(AUDIT_KEY, handler);

    return methodMetadata ?? classMetadata ?? null;
  }
}

export { Audit } from "../decorators/audit.decorator";
