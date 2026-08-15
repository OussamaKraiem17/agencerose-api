import { ExecutionContext } from "@nestjs/common";
import { lastValueFrom, of } from "rxjs";
import {
  Audit,
  AuditLogInterceptor,
} from "../src/common/interceptors/audit-log.interceptor";

describe("AuditLogInterceptor", () => {
  const buildPrismaMock = () =>
    ({
      auditLog: {
        create: jest.fn().mockResolvedValue({ id: "audit-1" }),
      },
    }) as any;

  const buildContext = (req: any, handler: Function) =>
    ({
      switchToHttp: () => ({ getRequest: () => req }),
      getHandler: () => handler,
      getClass: () => class TestController {},
    }) as ExecutionContext;

  it("creates an AuditLog entry for a decorated mutation", async () => {
    const prisma = buildPrismaMock();
    const handler = function createProperty() {
      return true;
    };
    Audit("Property")(handler);

    const request = {
      method: "POST",
      body: { title: "Villa", price: 200000 },
      params: { id: "prop-1" },
      user: { userId: "user-1", internalRole: "MANAGER" },
      ip: "127.0.0.1",
    };

    const interceptor = new AuditLogInterceptor(prisma);
    const result = await lastValueFrom(
      interceptor.intercept(buildContext(request, handler), {
        handle: () => of({ id: "prop-1", title: "Villa", price: 200000 }),
      }),
    );

    expect(result).toEqual({ id: "prop-1", title: "Villa", price: 200000 });
    expect(prisma.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: "POST",
          entityType: "Property",
          entityId: "prop-1",
          actorId: "user-1",
          ipAddress: "127.0.0.1",
          before: { title: "Villa", price: 200000 },
        }),
      }),
    );
  });

  it("does not create an AuditLog entry if the route is not decorated", async () => {
    const prisma = buildPrismaMock();
    const handler = function createProperty() {
      return true;
    };

    const request = {
      method: "DELETE",
      body: { id: "prop-2" },
      params: { id: "prop-2" },
      user: { id: "user-2" },
      ip: "127.0.0.1",
    };

    const interceptor = new AuditLogInterceptor(prisma);
    await lastValueFrom(
      interceptor.intercept(buildContext(request, handler), {
        handle: () => of({ id: "prop-2" }),
      }),
    );

    expect(prisma.auditLog.create).not.toHaveBeenCalled();
  });

  it("skips internal-only audit routes for non-internal users", async () => {
    const prisma = buildPrismaMock();
    const handler = function createCrmClient() {
      return true;
    };
    Audit("CRM", { internalOnly: true })(handler);

    const interceptor = new AuditLogInterceptor(prisma);
    await lastValueFrom(
      interceptor.intercept(
        buildContext(
          {
            method: "POST",
            body: { fullName: "Client" },
            user: { userId: "agency-1" },
          },
          handler,
        ),
        { handle: () => of({ id: "client-1" }) },
      ),
    );

    expect(prisma.auditLog.create).not.toHaveBeenCalled();
  });

  it("removes sensitive fields from audit data", async () => {
    const prisma = buildPrismaMock();
    const handler = function createOwner() {
      return true;
    };
    Audit("CRM", { internalOnly: true })(handler);

    const interceptor = new AuditLogInterceptor(prisma);
    await lastValueFrom(
      interceptor.intercept(
        buildContext(
          {
            method: "POST",
            body: { email: "owner@example.com", password: "secret" },
            user: { userId: "staff-1", internalRole: "MANAGER" },
          },
          handler,
        ),
        { handle: () => of({ id: "owner-1", accessToken: "hidden" }) },
      ),
    );

    expect(prisma.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          before: { email: "owner@example.com" },
          after: { id: "owner-1" },
        }),
      }),
    );
  });
});
