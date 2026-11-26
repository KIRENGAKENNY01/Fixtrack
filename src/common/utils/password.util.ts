import bcrypt from 'bcrypt';

/**
 * Bcrypt silently truncates input beyond 72 bytes, so the DTOs cap passwords
 * well below that.
 */
export const MAX_PASSWORD_LENGTH = 72;

const dummyHashes = new Map<number, Promise<string>>();

/**
 * A hash to compare against when no account matches, so an unknown email
 * costs the same as a wrong password. Computed with the configured cost so
 * both paths take the same time.
 */
function dummyHash(saltRounds: number): Promise<string> {
  let hash = dummyHashes.get(saltRounds);
  if (!hash) {
    hash = bcrypt.hash('fixtrack-timing-safe-placeholder', saltRounds);
    dummyHashes.set(saltRounds, hash);
  }
  return hash;
}

export function hashPassword(plainPassword: string, saltRounds: number): Promise<string> {
  return bcrypt.hash(plainPassword, saltRounds);
}

/**
 * Always performs a bcrypt comparison: with no stored hash it verifies
 * against a dummy hash and returns false, so response timing does not reveal
 * whether an email is registered.
 */
export async function verifyPassword(
  plainPassword: string,
  storedHash: string | null | undefined,
  saltRounds: number,
): Promise<boolean> {
  if (!storedHash) {
    await bcrypt.compare(plainPassword, await dummyHash(saltRounds));
    return false;
  }

  return bcrypt.compare(plainPassword, storedHash);
}
