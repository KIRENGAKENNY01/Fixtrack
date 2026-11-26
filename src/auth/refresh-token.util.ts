import { createHmac, randomBytes } from 'node:crypto';

/**
 * Refresh tokens are 384-bit random strings handed to the client once. Only a
 * keyed hash is persisted, so the database alone cannot mint a usable session.
 * The key is JWT_REFRESH_SECRET, which keeps the two token families' secrets
 * separate.
 */
export function generateRefreshToken(secret: string): { token: string; tokenHash: string } {
  const token = randomBytes(48).toString('base64url');
  return { token, tokenHash: hashRefreshToken(token, secret) };
}

export function hashRefreshToken(token: string, secret: string): string {
  return createHmac('sha256', secret).update(token).digest('hex');
}
