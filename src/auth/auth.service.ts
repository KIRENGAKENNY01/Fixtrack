import {
  ConflictException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { Prisma } from '../generated/prisma/client.js';
import { UserRole } from '../common/enums/user-role.enum.js';
import { UserStatus } from '../common/enums/user-status.enum.js';
import type {
  AccessTokenPayload,
  AuthenticatedUser,
} from '../common/interfaces/authenticated-user.interface.js';
import type { MessageResponseDto } from '../common/dto/message-response.dto.js';
import { isUniqueConstraintViolation } from '../common/prisma/prisma-errors.js';
import {
  publicUserSelect,
  toPublicUser,
  type PublicUser,
} from '../common/prisma/user-select.js';
import { durationToMilliseconds } from '../common/utils/duration.util.js';
import { hashPassword, verifyPassword } from '../common/utils/password.util.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { UsersService } from '../users/users.service.js';
import type { LoginDto } from './dto/login.dto.js';
import type { LogoutDto } from './dto/logout.dto.js';
import type { RefreshTokenDto } from './dto/refresh-token.dto.js';
import type { RegisterDto } from './dto/register.dto.js';
import { generateRefreshToken, hashRefreshToken } from './refresh-token.util.js';

interface IssuedTokens {
  accessToken: string;
  refreshToken: string;
  tokenType: string;
  accessTokenExpiresIn: number;
}

export interface AuthResult extends IssuedTokens {
  user: PublicUser;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly usersService: UsersService,
  ) {}

  private get saltRounds(): number {
    return Number(this.configService.get<string | number>('BCRYPT_SALT_ROUNDS') ?? 12);
  }

  private get accessTokenTtlMs(): number {
    return durationToMilliseconds(
      this.configService.getOrThrow<string>('JWT_ACCESS_TOKEN_EXPIRATION'),
    );
  }

  private get refreshTokenSecret(): string {
    return this.configService.getOrThrow<string>('JWT_REFRESH_SECRET');
  }

  private get refreshTokenTtlMs(): number {
    return durationToMilliseconds(
      this.configService.getOrThrow<string>('JWT_REFRESH_TOKEN_EXPIRATION'),
    );
  }

  /**
   * Public sign-up. The role is fixed to REQUESTER and the status to ACTIVE;
   * incoming `role` or `status` fields are rejected by validation before they
   * reach this method.
   */
  async register(dto: RegisterDto): Promise<PublicUser> {
    const existing = await this.prisma.user.findUnique({
      where: { email: dto.email },
      select: { id: true },
    });

    if (existing) {
      throw new ConflictException('An account with this email already exists');
    }

    const password = await hashPassword(dto.password, this.saltRounds);

    try {
      return await this.prisma.user.create({
        data: {
          firstName: dto.firstName,
          lastName: dto.lastName,
          email: dto.email,
          password,
          phoneNumber: dto.phoneNumber ?? null,
          role: UserRole.REQUESTER,
          status: UserStatus.ACTIVE,
        },
        select: publicUserSelect,
      });
    } catch (error) {
      // Two concurrent registrations can pass the check above; the unique
      // index is the real arbiter.
      if (isUniqueConstraintViolation(error)) {
        throw new ConflictException('An account with this email already exists');
      }
      throw error;
    }
  }

  async login(dto: LoginDto): Promise<AuthResult> {
    const user = await this.usersService.findByEmailWithPassword(dto.email);

    // Runs a bcrypt comparison even when no account matches, so the response
    // time does not disclose which emails are registered.
    const passwordMatches = await verifyPassword(
      dto.password,
      user?.password,
      this.saltRounds,
    );

    if (!user || !passwordMatches || user.deletedAt) {
      throw new UnauthorizedException('Invalid email or password');
    }

    this.assertAccountCanAuthenticate(user);

    const tokens = await this.issueTokens(user);
    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    return { ...tokens, user: toPublicUser(user) };
  }

  /**
   * Exchanges a refresh token for a new pair. The presented token is spent in
   * the same transaction that stores its replacement, and a replayed token
   * revokes the whole session family.
   */
  async refresh(dto: RefreshTokenDto): Promise<AuthResult> {
    const tokenHash = hashRefreshToken(dto.refreshToken, this.refreshTokenSecret);
    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (!stored) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    if (stored.revokedAt) {
      await this.revokeAllSessions(stored.userId);
      throw new UnauthorizedException('Refresh token has already been used');
    }

    if (stored.expiresAt.getTime() <= Date.now()) {
      throw new UnauthorizedException('Refresh token has expired');
    }

    if (stored.user.deletedAt) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    this.assertAccountCanAuthenticate(stored.user);

    const rotated = await this.rotateRefreshToken(stored, stored.user);

    return { ...rotated, user: toPublicUser(stored.user) };
  }

  async logout(actor: AuthenticatedUser, dto: LogoutDto): Promise<MessageResponseDto> {
    if (dto.refreshToken) {
      const tokenHash = hashRefreshToken(dto.refreshToken, this.refreshTokenSecret);
      const stored = await this.prisma.refreshToken.findUnique({
        where: { tokenHash },
        select: { userId: true },
      });

      if (stored && stored.userId !== actor.id) {
        throw new ForbiddenException('This refresh token does not belong to you');
      }

      await this.prisma.refreshToken.updateMany({
        where: { tokenHash, userId: actor.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    } else {
      await this.revokeAllSessions(actor.id);
    }

    return { message: 'Logged out successfully' };
  }

  async getCurrentUser(actor: AuthenticatedUser): Promise<PublicUser> {
    return this.usersService.getOwnProfile(actor);
  }

  private async issueTokens(
    user: Pick<Prisma.UserModel, 'id' | 'email' | 'role'>,
  ): Promise<IssuedTokens> {
    const accessToken = await this.jwtService.signAsync({
      sub: user.id,
      email: user.email,
      role: user.role,
    } satisfies AccessTokenPayload);

    const { token, tokenHash } = generateRefreshToken(this.refreshTokenSecret);
    await this.prisma.refreshToken.create({
      data: {
        tokenHash,
        userId: user.id,
        expiresAt: new Date(Date.now() + this.refreshTokenTtlMs),
      },
    });

    return {
      accessToken,
      refreshToken: token,
      tokenType: 'Bearer',
      accessTokenExpiresIn: Math.floor(this.accessTokenTtlMs / 1000),
    };
  }

  private async rotateRefreshToken(
    stored: { id: string; userId: string },
    user: Prisma.UserModel,
  ): Promise<IssuedTokens> {
    const { token, tokenHash } = generateRefreshToken(this.refreshTokenSecret);
    const accessToken = await this.jwtService.signAsync({
      sub: user.id,
      email: user.email,
      role: user.role,
    } satisfies AccessTokenPayload);

    await this.prisma.$transaction(async (tx) => {
      const revoked = await tx.refreshToken.updateMany({
        where: { id: stored.id, revokedAt: null },
        data: { revokedAt: new Date(), replacedByTokenHash: tokenHash },
      });

      if (revoked.count === 0) {
        // Another request spent this token first: treat it as a replay.
        throw new UnauthorizedException('Refresh token has already been used');
      }

      await tx.refreshToken.create({
        data: {
          tokenHash,
          userId: stored.userId,
          expiresAt: new Date(Date.now() + this.refreshTokenTtlMs),
        },
      });
    });

    return {
      accessToken,
      refreshToken: token,
      tokenType: 'Bearer',
      accessTokenExpiresIn: Math.floor(this.accessTokenTtlMs / 1000),
    };
  }

  private assertAccountCanAuthenticate(user: Prisma.UserModel): void {
    switch (user.status) {
      case UserStatus.ACTIVE:
        return;
      case UserStatus.PENDING_VERIFICATION:
        throw new ForbiddenException('Your account is pending verification');
      case UserStatus.INACTIVE:
        throw new ForbiddenException('Your account has been deactivated');
      case UserStatus.SUSPENDED:
        throw new ForbiddenException('Your account has been suspended');
    }
  }

  private async revokeAllSessions(userId: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
}
