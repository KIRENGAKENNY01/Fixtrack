import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Prisma } from '../generated/prisma/client.js';
import { UserRole } from '../common/enums/user-role.enum.js';
import { UserStatus } from '../common/enums/user-status.enum.js';
import type { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface.js';
import {
  canAssignRole,
  canManageUser,
  canViewUser,
  visibleRolesFor,
} from '../common/policies/user-policy.js';
import { isUniqueConstraintViolation } from '../common/prisma/prisma-errors.js';
import {
  publicUserSelect,
  toPublicUser,
  type PublicUser,
} from '../common/prisma/user-select.js';
import { hashPassword, verifyPassword } from '../common/utils/password.util.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateUserDto } from './dto/create-user.dto.js';
import type { QueryUsersDto } from './dto/query-users.dto.js';
import type { UpdatePasswordDto } from './dto/update-password.dto.js';
import type { UpdateUserStatusDto } from './dto/update-user-status.dto.js';
import type { UpdateUserDto } from './dto/update-user.dto.js';

const EMAIL_TAKEN_MESSAGE = 'An account with this email already exists';

export interface PaginatedUsers {
  data: PublicUser[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
  ) {}

  private get saltRounds(): number {
    return Number(this.configService.get<string | number>('BCRYPT_SALT_ROUNDS') ?? 12);
  }

  async create(dto: CreateUserDto, actor: AuthenticatedUser): Promise<PublicUser> {
    const role = dto.role ?? UserRole.REQUESTER;

    if (!canAssignRole(actor, role)) {
      throw new ForbiddenException('You are not allowed to assign this role');
    }

    await this.assertEmailAvailable(dto.email);
    const password = await hashPassword(dto.password, this.saltRounds);

    try {
      return await this.prisma.user.create({
        data: {
          firstName: dto.firstName,
          lastName: dto.lastName,
          email: dto.email,
          password,
          phoneNumber: dto.phoneNumber ?? null,
          role,
          status: dto.status ?? UserStatus.ACTIVE,
        },
        select: publicUserSelect,
      });
    } catch (error) {
      if (isUniqueConstraintViolation(error)) {
        throw new ConflictException(EMAIL_TAKEN_MESSAGE);
      }
      throw error;
    }
  }

  async findAll(query: QueryUsersDto, actor: AuthenticatedUser): Promise<PaginatedUsers> {
    const visibleRoles = visibleRolesFor(actor);

    if (visibleRoles !== undefined && visibleRoles.length === 0) {
      throw new ForbiddenException('You do not have permission to list users');
    }

    if (query.role && visibleRoles && !visibleRoles.includes(query.role)) {
      throw new ForbiddenException('You are not allowed to list users with this role');
    }

    const search = query.search?.trim();
    const where: Prisma.UserWhereInput = {
      deletedAt: null,
      ...(query.role
        ? { role: query.role }
        : visibleRoles
          ? { role: { in: visibleRoles } }
          : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(search
        ? {
            OR: [
              { firstName: { contains: search, mode: 'insensitive' } },
              { lastName: { contains: search, mode: 'insensitive' } },
              { email: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const skip = (query.page - 1) * query.limit;
    const [total, data] = await Promise.all([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        select: publicUserSelect,
        orderBy: { [query.sortBy]: query.sortOrder },
        skip,
        take: query.limit,
      }),
    ]);

    return {
      data,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    };
  }

  async findOne(id: string, actor: AuthenticatedUser): Promise<PublicUser> {
    const user = await this.getEntityOrThrow(id);

    if (!canViewUser(actor, user)) {
      throw new ForbiddenException('You are not allowed to view this account');
    }

    return toPublicUser(user);
  }

  async getOwnProfile(actor: AuthenticatedUser): Promise<PublicUser> {
    return this.findOne(actor.id, actor);
  }

  /** Used by JwtStrategy; only active, non-deleted accounts authenticate. */
  findActiveById(id: string): Promise<Prisma.UserModel | null> {
    return this.prisma.user.findFirst({
      where: { id, deletedAt: null, status: UserStatus.ACTIVE },
    });
  }

  /** Used by AuthService during sign-in; includes the password hash. */
  findByEmailWithPassword(email: string): Promise<Prisma.UserModel | null> {
    return this.prisma.user.findUnique({ where: { email } });
  }

  async update(
    id: string,
    dto: UpdateUserDto,
    actor: AuthenticatedUser,
  ): Promise<PublicUser> {
    const target = await this.getEntityOrThrow(id);
    const isSelf = actor.id === target.id;

    if (!isSelf && !canManageUser(actor, target)) {
      throw new ForbiddenException('You are not allowed to update this account');
    }

    if (dto.role !== undefined) {
      if (isSelf) {
        throw new ForbiddenException('You cannot change your own role');
      }
      if (!canAssignRole(actor, dto.role)) {
        throw new ForbiddenException('You are not allowed to assign this role');
      }
      if (dto.role !== UserRole.SUPER_ADMIN) {
        await this.assertNotLastSuperAdmin(target);
      }
    }

    const emailChanged = dto.email !== undefined && dto.email !== target.email;
    if (emailChanged && dto.email) {
      await this.assertEmailAvailable(dto.email, target.id);
    }

    const data: Prisma.UserUpdateInput = {};
    if (dto.firstName !== undefined) data.firstName = dto.firstName;
    if (dto.lastName !== undefined) data.lastName = dto.lastName;
    if (dto.email !== undefined) data.email = dto.email;
    if (dto.phoneNumber !== undefined) data.phoneNumber = dto.phoneNumber;
    if (dto.profileImage !== undefined) data.profileImage = dto.profileImage;
    if (dto.role !== undefined) data.role = dto.role;
    if (emailChanged) data.emailVerified = false;

    if (Object.keys(data).length === 0) {
      throw new BadRequestException('No changes were provided');
    }

    try {
      return await this.prisma.user.update({
        where: { id: target.id },
        data,
        select: publicUserSelect,
      });
    } catch (error) {
      if (isUniqueConstraintViolation(error)) {
        throw new ConflictException(EMAIL_TAKEN_MESSAGE);
      }
      throw error;
    }
  }

  /**
   * Self-service only: proving knowledge of the current password is what
   * authorises the change. All sessions are revoked in the same transaction.
   */
  async updatePassword(
    id: string,
    dto: UpdatePasswordDto,
    actor: AuthenticatedUser,
  ): Promise<void> {
    const target = await this.getEntityOrThrow(id);

    if (actor.id !== target.id) {
      throw new ForbiddenException('You can only change your own password');
    }

    const currentPasswordMatches = await verifyPassword(
      dto.currentPassword,
      target.password,
      this.saltRounds,
    );
    if (!currentPasswordMatches) {
      throw new BadRequestException('Current password is incorrect');
    }

    const reusesCurrentPassword = await verifyPassword(
      dto.newPassword,
      target.password,
      this.saltRounds,
    );
    if (reusesCurrentPassword) {
      throw new BadRequestException(
        'New password must be different from the current password',
      );
    }

    const password = await hashPassword(dto.newPassword, this.saltRounds);

    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: target.id }, data: { password } });
      await this.revokeSessions(tx, target.id);
    });
  }

  async updateStatus(
    id: string,
    dto: UpdateUserStatusDto,
    actor: AuthenticatedUser,
  ): Promise<PublicUser> {
    const target = await this.getEntityOrThrow(id);

    if (!canManageUser(actor, target)) {
      throw new ForbiddenException('You are not allowed to change this account status');
    }

    if (dto.status !== target.status) {
      if (dto.status !== UserStatus.ACTIVE) {
        await this.assertNotLastSuperAdmin(target);
      }

      return this.prisma.$transaction(async (tx) => {
        const updated = await tx.user.update({
          where: { id: target.id },
          data: { status: dto.status },
          select: publicUserSelect,
        });

        // Deactivating or suspending an account ends its sessions immediately.
        if (dto.status !== UserStatus.ACTIVE) {
          await this.revokeSessions(tx, target.id);
        }

        return updated;
      });
    }

    return toPublicUser(target);
  }

  /**
   * Soft deletion: the row is kept so other modules can still resolve
   * historical references, while the account can no longer sign in.
   */
  async remove(id: string, actor: AuthenticatedUser): Promise<void> {
    const target = await this.getEntityOrThrow(id);

    if (!canManageUser(actor, target)) {
      throw new ForbiddenException('You are not allowed to delete this account');
    }

    await this.assertNotLastSuperAdmin(target);

    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: target.id },
        data: { status: UserStatus.INACTIVE, deletedAt: new Date() },
      });
      await this.revokeSessions(tx, target.id);
    });
  }

  private async getEntityOrThrow(id: string): Promise<Prisma.UserModel> {
    const user = await this.prisma.user.findFirst({
      where: { id, deletedAt: null },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return user;
  }

  private async assertEmailAvailable(email: string, excludeId?: string): Promise<void> {
    const existing = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });

    if (existing && existing.id !== excludeId) {
      throw new ConflictException(EMAIL_TAKEN_MESSAGE);
    }
  }

  private async assertNotLastSuperAdmin(target: Prisma.UserModel): Promise<void> {
    if (target.role !== UserRole.SUPER_ADMIN) {
      return;
    }

    const remainingSuperAdmins = await this.prisma.user.count({
      where: {
        id: { not: target.id },
        role: UserRole.SUPER_ADMIN,
        status: UserStatus.ACTIVE,
        deletedAt: null,
      },
    });

    if (remainingSuperAdmins === 0) {
      throw new BadRequestException(
        'Cannot remove the last active SUPER_ADMIN account',
      );
    }
  }

  private async revokeSessions(
    tx: Prisma.TransactionClient,
    userId: string,
  ): Promise<void> {
    await tx.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
}
