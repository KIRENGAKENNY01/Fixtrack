//SetMetadata is a NestJS function that allows you to attach custom metadata to a class or method.
import { SetMetadata } from '@nestjs/common';
import type { UserRole } from '../../common/enums/user-role.enum.js';

export const ROLES_KEY = 'roles';

/** Restricts a route to the listed roles; enforced by RolesGuard. */
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);
