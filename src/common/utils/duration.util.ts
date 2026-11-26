const UNIT_TO_MS: Record<string, number> = {
  ms: 1,
  s: 1_000,
  m: 60_000,
  h: 3_600_000,
  d: 86_400_000,
};

/**
 * Converts a lifespan such as `15m` or `7d` into milliseconds. Used for the
 * `expiresAt` column, which the JWT library does not compute for us.
 */
export function durationToMilliseconds(value: string | number): number {
  if (typeof value === 'number') {
    return value * 1_000;
  }

  const match = /^(\d+)(ms|s|m|h|d)$/.exec(value.trim());
  if (!match) {
    throw new Error(`Unsupported duration "${value}". Use a value like 900s, 15m, 12h or 7d.`);
  }

  return Number(match[1]) * UNIT_TO_MS[match[2]];
}
