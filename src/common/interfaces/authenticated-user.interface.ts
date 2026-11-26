import type { UserRole } from '../enums/user-role.enum.js';

/** The authenticated principal attached to every request by JwtStrategy. */
export interface AuthenticatedUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: UserRole;
}

/** Claims carried by the short-lived access token. */
export interface AccessTokenPayload {
  sub: string;
  email: string;
  role: UserRole;
}
