/**
 * Bootstrap the first administrator.
 *
 * Public registration (POST /auth/register) can only create REQUESTER accounts
 * and every /users route requires ADMIN or SUPER_ADMIN, so the first privileged
 * account cannot come from the API at all. This script creates it, or repairs
 * an existing account with the same email.
 *
 *   npm run prisma:seed
 *
 * Override the defaults with SEED_SUPER_ADMIN_EMAIL / SEED_SUPER_ADMIN_PASSWORD.
 * Running it again re-asserts the role, the status and the password, and ends
 * any session opened with the previous one.
 */
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { UserRole } from '../src/common/enums/user-role.enum.js';
import { UserStatus } from '../src/common/enums/user-status.enum.js';
import { hashPassword } from '../src/common/utils/password.util.js';
import { PrismaClient } from '../src/generated/prisma/client.js';

const DEFAULT_EMAIL = 'superadmin@fixtrack.local';
const DEFAULT_PASSWORD = 'Sup3r!Admin#2026';

async function main(): Promise<void> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL is not set. Add it to .env before seeding.');
  }

  const email = (process.env.SEED_SUPER_ADMIN_EMAIL ?? DEFAULT_EMAIL)
    .trim()
    .toLowerCase();
  const password = process.env.SEED_SUPER_ADMIN_PASSWORD ?? DEFAULT_PASSWORD;
  const saltRounds = Number(process.env.BCRYPT_SALT_ROUNDS ?? 12);

  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString }),
  });

  try {
    const passwordHash = await hashPassword(password, saltRounds);
    const existing = await prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });

    const data = {
      role: UserRole.SUPER_ADMIN,
      status: UserStatus.ACTIVE,
      emailVerified: true,
      deletedAt: null,
      password: passwordHash,
    } as const;

    const user = existing
      ? await prisma.user.update({
          where: { id: existing.id },
          data,
          select: { id: true, email: true, role: true, status: true },
        })
      : await prisma.user.create({
          data: {
            ...data,
            firstName: 'Super',
            lastName: 'Admin',
            email,
          },
          select: { id: true, email: true, role: true, status: true },
        });

    // A new password invalidates the sessions opened with the old one, the same
    // way UsersService.updatePassword does.
    if (existing) {
      await prisma.refreshToken.updateMany({
        where: { userId: existing.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }

    console.log(`${existing ? 'Updated' : 'Created'} SUPER_ADMIN account`);
    console.log(`  id:       ${user.id}`);
    console.log(`  email:    ${user.email}`);
    console.log(`  password: ${password}`);
    console.log(`  role:     ${user.role} (${user.status})`);

    if (!process.env.SEED_SUPER_ADMIN_PASSWORD) {
      console.log(
        '\nThis is the built-in development password. Set SEED_SUPER_ADMIN_PASSWORD before using this script anywhere else.',
      );
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error('Seeding failed:', error);
  process.exitCode = 1;
});
