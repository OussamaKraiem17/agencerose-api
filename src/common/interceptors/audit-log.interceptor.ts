import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from "@nestjs/common";
import { mergeMap, Observable } from "rxjs";
import { PrismaService } from "../../prisma/prisma.service";
import { AUDIT_KEY, AuditMetadata } from "../decorators/audit.decorator";

@Injectable()
export class AuditLogInterceptor implements NestInterceptor {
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

        await this.prisma.auditLog.create({
          data: {
            actorId: req.user?.userId ?? req.user?.sub ?? req.user?.id ?? null,
            action: this.actionName(req),
            entityType: auditMetadata.entityType,
            entityId: String(entityId ?? ""),
            before,
            after: this.sanitize(response ?? null),
            ipAddress: req.ip ?? req.headers?.["x-forwarded-for"] ?? null,
          },
        });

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

  private sanitize(value: any): any {
    if (Array.isArray(value)) return value.map((entry) => this.sanitize(entry));
    if (!value || typeof value !== "object") return value;

    const sensitive = new Set([
      "password",
      "passwordHash",
      "token",
      "accessToken",
      "refreshToken",
      "authorization",
    ]);
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => !sensitive.has(key))
        .map(([key, entry]) => [key, this.sanitize(entry)]),
    );
  }

  private getAuditMetadata(context: ExecutionContext): AuditMetadata | null {
    const handler = context.getHandler();
    const classMetadata = Reflect.getMetadata(AUDIT_KEY, context.getClass());
    const methodMetadata = Reflect.getMetadata(AUDIT_KEY, handler);

    return methodMetadata ?? classMetadata ?? null;
  }
}

export { Audit } from "../decorators/audit.decorator";
