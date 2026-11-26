import type { AuthenticatedUser } from '../interfaces/authenticated-user.interface.js';
import { UserRole } from '../enums/user-role.enum.js';

interface TargetUser {
  id: string;
  role: UserRole;
}

const OPERATIONAL_ROLES: readonly UserRole[] = [UserRole.TECHNICIAN, UserRole.REQUESTER];

/** Roles an ADMIN may hand out: operational roles plus facility managers. */
const ADMIN_ASSIGNABLE_ROLES: readonly UserRole[] = [
  UserRole.FACILITY_MANAGER,
  ...OPERATIONAL_ROLES,
];

/**
 * Single place where FixTrack's user-administration rules live. The services
 * call these predicates; no controller or client payload decides access.
 */
export function canAssignRole(actor: AuthenticatedUser, role: UserRole): boolean {
  switch (actor.role) {
    case UserRole.SUPER_ADMIN:
      return true;
    case UserRole.ADMIN:
      // includes() checks whether the requested role exists inside the array.
      return ADMIN_ASSIGNABLE_ROLES.includes(role);
    case UserRole.FACILITY_MANAGER:
      return OPERATIONAL_ROLES.includes(role);
    default:
      return false;
  }
}

export function canViewUser(actor: AuthenticatedUser, target: TargetUser): boolean {
  // every authenticated user can view their own account.
  if (actor.id === target.id) {
    return true;
  }

  // A facility manager can view technicians and requesters, but not administrators.
  switch (actor.role) {
    case UserRole.SUPER_ADMIN:
    case UserRole.ADMIN:
      return true;
    case UserRole.FACILITY_MANAGER:
      return OPERATIONAL_ROLES.includes(target.role);
    default:
      return false;
  }
}

/** Administrative actions on another account (status, deletion, role change). */
export function canManageUser(actor: AuthenticatedUser, target: TargetUser): boolean {
  if (actor.id === target.id) {
    return false;
  }

  switch (actor.role) {
    case UserRole.SUPER_ADMIN:
      return true;
    case UserRole.ADMIN:
      return target.role !== UserRole.SUPER_ADMIN;
    case UserRole.FACILITY_MANAGER:
      return OPERATIONAL_ROLES.includes(target.role);
    default:
      return false;
  }
}

/**
 * Roles an actor may list. `undefined` means every role; an empty list means
 * the actor has no user-directory access at all.
 */

// This function determines which categories of users someone is allowed to see in the user directory.
export function visibleRolesFor(actor: AuthenticatedUser): UserRole[] | undefined {
  switch (actor.role) {
    case UserRole.SUPER_ADMIN:
    case UserRole.ADMIN:
      return undefined;
    case UserRole.FACILITY_MANAGER:
      return [...OPERATIONAL_ROLES];
    default:
      return [];
  }
}
