import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { FORBIDDEN_ROLES_KEY } from '../decorators/roles.decorator';

export const ROLES_KEY = 'roles';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<string[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const forbiddenRoles = this.reflector.getAllAndOverride<string[]>(FORBIDDEN_ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if ((!requiredRoles || requiredRoles.length === 0) && (!forbiddenRoles || forbiddenRoles.length === 0)) {
      return true;
    }

    const req = context.switchToHttp().getRequest();
    const user = req?.user;

    if (!user) {
      throw new UnauthorizedException('User not authenticated');
    }

    const userRoles = new Set<string>();

    if (user.internalRole) {
      userRoles.add(user.internalRole);
    }

    if (Array.isArray(user.roles)) {
      for (const entry of user.roles) {
        if (entry && typeof entry === 'object') {
          if (entry.role) userRoles.add(entry.role);
          if (entry.name) userRoles.add(entry.name);
        } else if (typeof entry === 'string') {
          userRoles.add(entry);
        }
      }
    }

    if (Array.isArray(user.externalRoles)) {
      for (const role of user.externalRoles) {
        userRoles.add(role);
      }
    }

    if (user.role) userRoles.add(user.role);

    if (forbiddenRoles?.some((role) => userRoles.has(role))) {
      throw new ForbiddenException('Role is not permitted on this resource');
    }

    const hasRequiredRole = requiredRoles?.some((role) => userRoles.has(role)) ?? true;

    if (!hasRequiredRole) {
      throw new ForbiddenException('Insufficient role permissions');
    }

    return true;
  }
}

export { Roles } from '../decorators/roles.decorator';
