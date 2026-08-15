import { ExecutionContext, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ExternalRole } from '@prisma/client';
import { FORBIDDEN_ROLES_KEY } from '../src/common/decorators/roles.decorator';
import { RolesGuard, ROLES_KEY } from '../src/common/guards/roles.guard';

describe('RolesGuard', () => {
  const guard = new RolesGuard(new Reflector());

  const buildContext = (user: any, handler: Function, controller: Function = class TestController {}) =>
    ({
      switchToHttp: () => ({ getRequest: () => ({ user }) }),
      getHandler: () => handler,
      getClass: () => controller,
    }) as ExecutionContext;

  it('allows access when the user has the required role', () => {
    const handler = function testRoute() {
      return true;
    };
    Reflect.defineMetadata(ROLES_KEY, [ExternalRole.CLIENT], handler);

    const context = buildContext({ roles: [{ role: ExternalRole.CLIENT }] }, handler);

    expect(guard.canActivate(context)).toBe(true);
  });

  it('throws 403 when the user does not have the required role', () => {
    const handler = function testRoute() {
      return true;
    };
    Reflect.defineMetadata(ROLES_KEY, [ExternalRole.AGENT], handler);

    const context = buildContext({ roles: [{ role: ExternalRole.CLIENT }] }, handler);

    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
  });

  it('throws 403 when the user has a role forbidden by the controller', () => {
    const handler = function crmRoute() {
      return true;
    };
    class CrmController {}
    Reflect.defineMetadata(ROLES_KEY, ['ADMIN', 'MANAGER'], handler);
    Reflect.defineMetadata(FORBIDDEN_ROLES_KEY, ['ADMIN', 'SUPER_ADMIN'], CrmController);

    const context = buildContext({ internalRole: 'ADMIN' }, handler, CrmController);

    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
  });

  it('throws 401 when the user is not authenticated', () => {
    const handler = function testRoute() {
      return true;
    };
    Reflect.defineMetadata(ROLES_KEY, [ExternalRole.CLIENT], handler);

    const context = buildContext(undefined, handler);

    expect(() => guard.canActivate(context)).toThrow(UnauthorizedException);
  });

  it('allows access when no roles are required on the route', () => {
    const handler = function testRoute() {
      return true;
    };

    const context = buildContext({ id: 'user-1' }, handler);

    expect(guard.canActivate(context)).toBe(true);
  });
});
