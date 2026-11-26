import { UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '../../common/enums/user-role.enum.js';
import { JwtAuthGuard } from './jwt-auth.guard.js';

describe('JwtAuthGuard', () => {
  const actor = {
    id: 'user-id',
    email: 'amara@example.com',
    firstName: 'Amara',
    lastName: 'Nkosi',
    role: UserRole.REQUESTER,
  };

  const context = {
    getHandler: () => ({}),
    getClass: () => ({}),
  } as unknown as ExecutionContext;

  it('lets @Public() routes through without a token', () => {
    const reflector = { getAllAndOverride: vi.fn().mockReturnValue(true) };
    const guard = new JwtAuthGuard(reflector as unknown as Reflector);

    expect(guard.canActivate(context)).toBe(true);
  });

  it('rejects a request with no authenticated user', () => {
    const guard = new JwtAuthGuard({ getAllAndOverride: vi.fn() } as unknown as Reflector);

    expect(() => guard.handleRequest(null, false, undefined)).toThrow(
      UnauthorizedException,
    );
  });

  it('reports an expired access token', () => {
    const guard = new JwtAuthGuard({ getAllAndOverride: vi.fn() } as unknown as Reflector);

    expect(() =>
      guard.handleRequest(null, false, { name: 'TokenExpiredError' }),
    ).toThrow('Access token has expired');
  });

  it('reports an invalid access token', () => {
    const guard = new JwtAuthGuard({ getAllAndOverride: vi.fn() } as unknown as Reflector);

    expect(() =>
      guard.handleRequest(null, false, { name: 'JsonWebTokenError' }),
    ).toThrow('Invalid or missing access token');
  });

  it('returns the user for a valid token', () => {
    const guard = new JwtAuthGuard({ getAllAndOverride: vi.fn() } as unknown as Reflector);

    expect(guard.handleRequest(null, actor, undefined)).toBe(actor);
  });
});
