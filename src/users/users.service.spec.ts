import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, type TestingModule } from '@nestjs/testing';
import bcrypt from 'bcrypt';
import type { Prisma } from '../generated/prisma/client.js';
import { UserRole } from '../common/enums/user-role.enum.js';
import { UserStatus } from '../common/enums/user-status.enum.js';
import type { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface.js';
import { hashPassword } from '../common/utils/password.util.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { UsersService } from './users.service.js';

function createPrismaMock() {
  const mock = {
    user: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    refreshToken: {
      updateMany: vi.fn(),
    },
    $transaction: vi.fn(),
  };

  mock.$transaction.mockImplementation((input: unknown) =>
    typeof input === 'function'
      ? (input as (tx: unknown) => Promise<unknown>)(mock)
      : Promise.all(input as Promise<unknown>[]),
  );

  return mock;
}

describe('UsersService', () => {
  let service: UsersService;
  let prisma: ReturnType<typeof createPrismaMock>;
  let hashedPassword: string;

  const superAdmin: AuthenticatedUser = {
    id: 'super-admin-id',
    email: 'root@fixtrack.test',
    firstName: 'Root',
    lastName: 'Admin',
    role: UserRole.SUPER_ADMIN,
  };
  const admin: AuthenticatedUser = {
    id: 'admin-id',
    email: 'admin@fixtrack.test',
    firstName: 'Ada',
    lastName: 'Admin',
    role: UserRole.ADMIN,
  };
  const manager: AuthenticatedUser = {
    id: 'manager-id',
    email: 'manager@fixtrack.test',
    firstName: 'Mo',
    lastName: 'Manager',
    role: UserRole.FACILITY_MANAGER,
  };
  const technician: AuthenticatedUser = {
    id: 'technician-id',
    email: 'tech@fixtrack.test',
    firstName: 'Tia',
    lastName: 'Tech',
    role: UserRole.TECHNICIAN,
  };

  const buildUser = (overrides: Partial<Prisma.UserModel> = {}): Prisma.UserModel => ({
    id: technician.id,
    firstName: technician.firstName,
    lastName: technician.lastName,
    email: technician.email,
    password: hashedPassword,
    phoneNumber: null,
    role: UserRole.TECHNICIAN,
    status: UserStatus.ACTIVE,
    profileImage: null,
    emailVerified: false,
    lastLoginAt: null,
    deletedAt: null,
    createdAt: new Date('2026-01-01T08:00:00.000Z'),
    updatedAt: new Date('2026-01-01T08:00:00.000Z'),
    ...overrides,
  });

  beforeAll(async () => {
    hashedPassword = await hashPassword('Str0ng!Passw0rd', 4);
  });

  beforeEach(async () => {
    prisma = createPrismaMock();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: PrismaService, useValue: prisma },
        {
          provide: ConfigService,
          useValue: {
            get: vi.fn((key: string) =>
              key === 'BCRYPT_SALT_ROUNDS' ? 4 : undefined,
            ),
          },
        },
      ],
    }).compile();

    service = module.get<UsersService>(UsersService);
  });

  describe('create', () => {
    it('creates an account with the requested role and a hashed password', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      prisma.user.create.mockResolvedValue(buildUser());

      await service.create(
        {
          firstName: 'Tia',
          lastName: 'Tech',
          email: 'tech@fixtrack.test',
          password: 'Str0ng!Passw0rd',
          role: UserRole.TECHNICIAN,
        },
        admin,
      );

      const data = prisma.user.create.mock.calls[0][0].data;
      expect(data.role).toBe(UserRole.TECHNICIAN);
      expect(data.password).not.toBe('Str0ng!Passw0rd');
      await expect(bcrypt.compare('Str0ng!Passw0rd', data.password)).resolves.toBe(true);
    });

    it('rejects a duplicate email', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: 'existing' });

      await expect(
        service.create(
          {
            firstName: 'Tia',
            lastName: 'Tech',
            email: 'tech@fixtrack.test',
            password: 'Str0ng!Passw0rd',
          },
          admin,
        ),
      ).rejects.toBeInstanceOf(ConflictException);

      expect(prisma.user.create).not.toHaveBeenCalled();
    });

    it('refuses a role the caller may not assign', async () => {
      await expect(
        service.create(
          {
            firstName: 'Root',
            lastName: 'Two',
            email: 'root2@fixtrack.test',
            password: 'Str0ng!Passw0rd',
            role: UserRole.SUPER_ADMIN,
          },
          manager,
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);

      expect(prisma.user.create).not.toHaveBeenCalled();
    });
  });

  describe('findAll', () => {
    it('returns a page of users with pagination metadata', async () => {
      prisma.user.count.mockResolvedValue(42);
      prisma.user.findMany.mockResolvedValue([buildUser()]);

      const result = await service.findAll(
        { page: 1, limit: 20, sortBy: 'createdAt', sortOrder: 'desc' } as never,
        admin,
      );

      expect(result.data).toHaveLength(1);
      expect(result.meta).toEqual({ page: 1, limit: 20, total: 42, totalPages: 3 });
      expect(prisma.user.findMany.mock.calls[0][0]).toMatchObject({
        skip: 0,
        take: 20,
        orderBy: { createdAt: 'desc' },
      });
    });

    it('applies pagination offsets', async () => {
      prisma.user.count.mockResolvedValue(25);
      prisma.user.findMany.mockResolvedValue([]);

      const result = await service.findAll(
        { page: 3, limit: 10, sortBy: 'email', sortOrder: 'asc' } as never,
        admin,
      );

      expect(prisma.user.findMany.mock.calls[0][0]).toMatchObject({
        skip: 20,
        take: 10,
        orderBy: { email: 'asc' },
      });
      expect(result.meta.totalPages).toBe(3);
    });

    it('searches names and email case-insensitively', async () => {
      prisma.user.count.mockResolvedValue(0);
      prisma.user.findMany.mockResolvedValue([]);

      await service.findAll(
        { page: 1, limit: 20, search: ' amara ', sortBy: 'createdAt', sortOrder: 'desc' } as never,
        admin,
      );

      const where = prisma.user.findMany.mock.calls[0][0].where;
      expect(where.OR).toEqual([
        { firstName: { contains: 'amara', mode: 'insensitive' } },
        { lastName: { contains: 'amara', mode: 'insensitive' } },
        { email: { contains: 'amara', mode: 'insensitive' } },
      ]);
    });

    it('filters by role and status', async () => {
      prisma.user.count.mockResolvedValue(1);
      prisma.user.findMany.mockResolvedValue([buildUser()]);

      await service.findAll(
        {
          page: 1,
          limit: 20,
          role: UserRole.TECHNICIAN,
          status: UserStatus.SUSPENDED,
          sortBy: 'createdAt',
          sortOrder: 'desc',
        } as never,
        admin,
      );

      const where = prisma.user.findMany.mock.calls[0][0].where;
      expect(where.role).toBe(UserRole.TECHNICIAN);
      expect(where.status).toBe(UserStatus.SUSPENDED);
      expect(where.deletedAt).toBeNull();
    });

    it('limits a facility manager to operational roles', async () => {
      prisma.user.count.mockResolvedValue(0);
      prisma.user.findMany.mockResolvedValue([]);

      await service.findAll(
        { page: 1, limit: 20, sortBy: 'createdAt', sortOrder: 'desc' } as never,
        manager,
      );

      const where = prisma.user.findMany.mock.calls[0][0].where;
      expect(where.role).toEqual({ in: [UserRole.TECHNICIAN, UserRole.REQUESTER] });
    });

    it('refuses a facility manager asking for an administrative role', async () => {
      await expect(
        service.findAll(
          {
            page: 1,
            limit: 20,
            role: UserRole.ADMIN,
            sortBy: 'createdAt',
            sortOrder: 'desc',
          } as never,
          manager,
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('findOne', () => {
    it('returns the user without secrets', async () => {
      prisma.user.findFirst.mockResolvedValue(buildUser());

      const result = await service.findOne(technician.id, technician);

      expect(result).not.toHaveProperty('password');
      expect(result.email).toBe(technician.email);
    });

    it('throws NotFound for a missing user', async () => {
      prisma.user.findFirst.mockResolvedValue(null);

      await expect(service.findOne('missing-id', admin)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('forbids a technician reading another account', async () => {
      prisma.user.findFirst.mockResolvedValue(buildUser({ id: 'other-user' }));

      await expect(service.findOne('other-user', technician)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });
  });

  describe('update', () => {
    it('updates the caller’s own profile fields', async () => {
      prisma.user.findFirst.mockResolvedValue(buildUser());
      prisma.user.update.mockResolvedValue(buildUser({ firstName: 'Tiana' }));

      const result = await service.update(
        technician.id,
        { firstName: 'Tiana' },
        technician,
      );

      expect(prisma.user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: technician.id },
          data: { firstName: 'Tiana' },
        }),
      );
      expect(result.firstName).toBe('Tiana');
    });

    it('rejects an empty update', async () => {
      prisma.user.findFirst.mockResolvedValue(buildUser());

      await expect(service.update(technician.id, {}, technician)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('refuses a self role change', async () => {
      prisma.user.findFirst.mockResolvedValue(buildUser());

      await expect(
        service.update(technician.id, { role: UserRole.SUPER_ADMIN }, technician),
      ).rejects.toBeInstanceOf(ForbiddenException);

      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('refuses a technician editing another account', async () => {
      prisma.user.findFirst.mockResolvedValue(buildUser({ id: 'someone-else' }));

      await expect(
        service.update('someone-else', { firstName: 'Hacked' }, technician),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('refuses an ADMIN editing a SUPER_ADMIN', async () => {
      prisma.user.findFirst.mockResolvedValue(
        buildUser({ id: superAdmin.id, role: UserRole.SUPER_ADMIN }),
      );

      await expect(
        service.update(superAdmin.id, { firstName: 'Nope' }, admin),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('refuses an ADMIN promoting someone to SUPER_ADMIN', async () => {
      prisma.user.findFirst.mockResolvedValue(buildUser());

      await expect(
        service.update(technician.id, { role: UserRole.SUPER_ADMIN }, admin),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('lets a SUPER_ADMIN change another user’s role', async () => {
      prisma.user.findFirst.mockResolvedValue(buildUser());
      prisma.user.update.mockResolvedValue(buildUser({ role: UserRole.FACILITY_MANAGER }));

      await service.update(technician.id, { role: UserRole.FACILITY_MANAGER }, superAdmin);

      expect(prisma.user.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: { role: UserRole.FACILITY_MANAGER } }),
      );
    });

    it('resets emailVerified when the email changes and checks uniqueness', async () => {
      prisma.user.findFirst.mockResolvedValue(buildUser());
      prisma.user.findUnique.mockResolvedValue(null);
      prisma.user.update.mockResolvedValue(buildUser({ email: 'new@fixtrack.test' }));

      await service.update(technician.id, { email: 'new@fixtrack.test' }, technician);

      expect(prisma.user.update.mock.calls[0][0].data).toEqual({
        email: 'new@fixtrack.test',
        emailVerified: false,
      });
    });
  });

  describe('updatePassword', () => {
    it('hashes the new password and revokes every session', async () => {
      prisma.user.findFirst.mockResolvedValue(buildUser());
      prisma.user.update.mockResolvedValue(buildUser());
      prisma.refreshToken.updateMany.mockResolvedValue({ count: 2 });

      await service.updatePassword(
        technician.id,
        { currentPassword: 'Str0ng!Passw0rd', newPassword: 'N3w!Passw0rd' },
        technician,
      );

      const storedPassword = prisma.user.update.mock.calls[0][0].data.password;
      expect(storedPassword).not.toBe('N3w!Passw0rd');
      await expect(bcrypt.compare('N3w!Passw0rd', storedPassword)).resolves.toBe(true);

      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { userId: technician.id, revokedAt: null },
        data: { revokedAt: expect.any(Date) },
      });
    });

    it('rejects an incorrect current password', async () => {
      prisma.user.findFirst.mockResolvedValue(buildUser());

      await expect(
        service.updatePassword(
          technician.id,
          { currentPassword: 'Wr0ng!Passw0rd', newPassword: 'N3w!Passw0rd' },
          technician,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(prisma.refreshToken.updateMany).not.toHaveBeenCalled();
    });

    it('rejects reusing the current password', async () => {
      prisma.user.findFirst.mockResolvedValue(buildUser());

      await expect(
        service.updatePassword(
          technician.id,
          { currentPassword: 'Str0ng!Passw0rd', newPassword: 'Str0ng!Passw0rd' },
          technician,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('refuses changing another user’s password', async () => {
      prisma.user.findFirst.mockResolvedValue(buildUser({ id: 'someone-else' }));

      await expect(
        service.updatePassword(
          'someone-else',
          { currentPassword: 'Str0ng!Passw0rd', newPassword: 'N3w!Passw0rd' },
          technician,
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('updateStatus', () => {
    it('suspends an account and revokes its sessions', async () => {
      prisma.user.findFirst.mockResolvedValue(buildUser());
      prisma.user.update.mockResolvedValue(buildUser({ status: UserStatus.SUSPENDED }));
      prisma.refreshToken.updateMany.mockResolvedValue({ count: 1 });

      const result = await service.updateStatus(
        technician.id,
        { status: UserStatus.SUSPENDED },
        admin,
      );

      expect(result.status).toBe(UserStatus.SUSPENDED);
      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { userId: technician.id, revokedAt: null },
        data: { revokedAt: expect.any(Date) },
      });
    });

    it('does not revoke sessions when activating an account', async () => {
      prisma.user.findFirst.mockResolvedValue(
        buildUser({ status: UserStatus.INACTIVE }),
      );
      prisma.user.update.mockResolvedValue(buildUser({ status: UserStatus.ACTIVE }));

      await service.updateStatus(
        technician.id,
        { status: UserStatus.ACTIVE },
        admin,
      );

      expect(prisma.refreshToken.updateMany).not.toHaveBeenCalled();
    });

    it('refuses a manager changing an administrator status', async () => {
      prisma.user.findFirst.mockResolvedValue(
        buildUser({ id: admin.id, role: UserRole.ADMIN }),
      );

      await expect(
        service.updateStatus(admin.id, { status: UserStatus.SUSPENDED }, manager),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('refuses changing your own status', async () => {
      prisma.user.findFirst.mockResolvedValue(
        buildUser({ id: 'admin-id', role: UserRole.ADMIN }),
      );

      await expect(
        service.updateStatus(admin.id, { status: UserStatus.INACTIVE }, admin),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('remove', () => {
    it('soft-deletes an account and revokes its sessions', async () => {
      prisma.user.findFirst.mockResolvedValue(buildUser());
      prisma.user.update.mockResolvedValue(buildUser());
      prisma.refreshToken.updateMany.mockResolvedValue({ count: 1 });

      await service.remove(technician.id, admin);

      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: technician.id },
        data: { status: UserStatus.INACTIVE, deletedAt: expect.any(Date) },
      });
      expect(prisma.refreshToken.updateMany).toHaveBeenCalled();
    });

    it('refuses a technician deleting another account', async () => {
      prisma.user.findFirst.mockResolvedValue(buildUser({ id: 'someone-else' }));

      await expect(service.remove('someone-else', technician)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });

    it('never deletes the last active SUPER_ADMIN', async () => {
      prisma.user.findFirst.mockResolvedValue(
        buildUser({ id: 'other-super-admin', role: UserRole.SUPER_ADMIN }),
      );
      prisma.user.count.mockResolvedValue(0);

      await expect(
        service.remove('other-super-admin', superAdmin),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(prisma.user.update).not.toHaveBeenCalled();
    });
  });
});
