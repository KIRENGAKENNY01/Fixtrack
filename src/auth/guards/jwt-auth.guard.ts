import {
  Injectable,
  UnauthorizedException,
  type ExecutionContext,
} from '@nestjs/common';
// @Injectable() tells NestJS that this class can participate in its dependency injection system.
// Because your guard needs another service called Reflector.

/**This is a built-in NestJS HTTP exception.
It represents HTTP status code 401. */

/** ExecutionContext is an interface that provides methods to access the details of the current request being processed by the guard. */


import { Reflector } from '@nestjs/core';
//Reflector allows you to retrieve that metadata. the role metadata that you attached to the route handler using the @Roles() decorator.

import { AuthGuard } from '@nestjs/passport';
/** This is the foundation of your JWT authentication guard.
Passport is an authentication middleware framework.
NestJS integrates Passport through @nestjs/passport. */

import type { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface.js';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator.js';

/**
 * Global authentication guard. Every route needs a valid access token unless
 * it opts out with @Public().
 */
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
/**
JwtStrategy
=>Knows how to validate JWT tokens
AuthGuard('jwt')  parent class
=>Uses the registered JWT strategy
JwtAuthGuard
=>Adds your application's authentication rules
 */

  constructor(private readonly reflector: Reflector) {
    super();
  }
/**
private readonly reflector: Reflector;
constructor(reflector: Reflector) {
    this.reflector = reflector;
    super();
} */

  override canActivate(context: ExecutionContext) {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),  //handler is the method that handles the incoming request. In a controller, this would be the method decorated with @Get(), @Post(), etc.
      context.getClass(),
    ]);

    if (isPublic) {
      return true;
    }

    return super.canActivate(context);
  }

  override handleRequest<TUser = AuthenticatedUser>(
    error: unknown,
    user: TUser | false,
    info: unknown,
  ): TUser {
    if (error || !user) {
      const expired =
        typeof info === 'object' &&
        info !== null &&
        'name' in info &&
        (info as { name?: string }).name === 'TokenExpiredError';
/**This might look complicated, but it is simply checking whether the authentication failure happened because the JWT expired. */
      throw new UnauthorizedException(
        expired ? 'Access token has expired' : 'Invalid or missing access token',
      );
    }

    return user;
  }
}


