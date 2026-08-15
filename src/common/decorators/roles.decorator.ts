import { SetMetadata } from '@nestjs/common';
import { ExternalRole, InternalRole } from '@prisma/client';

export const ROLES_KEY = 'roles';
export const FORBIDDEN_ROLES_KEY = 'forbidden_roles';
export type AppRole = ExternalRole | InternalRole;

export const Roles = (...roles: Array<AppRole | AppRole[]>) =>
  SetMetadata(
    ROLES_KEY,
    roles.flat().filter((role): role is AppRole => Boolean(role)),
  );

export const ForbiddenRoles = (...roles: Array<AppRole | AppRole[]>) =>
  SetMetadata(
    FORBIDDEN_ROLES_KEY,
    roles.flat().filter((role): role is AppRole => Boolean(role)),
  );
