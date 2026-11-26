/**
 * Environment used by the end-to-end suite. It points at a dedicated test
 * database so `npm run test:e2e` can never touch development data.
 */
export const testEnvironment = {
  NODE_ENV: 'test',
  // The suite never binds a port, but the config validator still checks it,
  // and some shells export PORT=0.
  PORT: '3000',
  DATABASE_URL:
    process.env.TEST_DATABASE_URL ??
    'postgresql://postgres@127.0.0.1:55432/fixtrack_test?schema=public',
  JWT_SECRET: 'test-access-secret-that-is-at-least-32-bytes',
  JWT_ACCESS_TOKEN_EXPIRATION: '15m',
  JWT_REFRESH_SECRET: 'test-refresh-secret-that-is-at-least-32-bytes',
  JWT_REFRESH_TOKEN_EXPIRATION: '7d',
  BCRYPT_SALT_ROUNDS: '4',
  FRONTEND_URL: 'http://localhost:3001',
} satisfies Record<string, string>;
