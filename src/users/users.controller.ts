import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { UserRole } from '../common/enums/user-role.enum.js';
import type { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { CreateUserDto } from './dto/create-user.dto.js';
import { PublicUserDto } from './dto/public-user.dto.js';
import { QueryUsersDto } from './dto/query-users.dto.js';
import { UpdatePasswordDto } from './dto/update-password.dto.js';
import { UpdateUserStatusDto } from './dto/update-user-status.dto.js';
import { UpdateUserDto } from './dto/update-user.dto.js';
import { UsersService, type PaginatedUsers } from './users.service.js';

const uuidParam = new ParseUUIDPipe({ version: '4' });

@ApiTags('User Management')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Post()
  @Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FACILITY_MANAGER)
  @ApiOperation({
    summary: 'Create a user account',
    description:
      'Administrators choose the role, within their own authority: ADMIN cannot create SUPER_ADMIN or ADMIN accounts, FACILITY_MANAGER only TECHNICIAN and REQUESTER.',
  })
  @ApiCreatedResponse({ description: 'The created account.', type: PublicUserDto })
  @ApiBadRequestResponse({ description: 'Validation failed.' })
  @ApiConflictResponse({ description: 'The email address is already registered.' })
  @ApiForbiddenResponse({ description: 'The role is outside the caller’s authority.' })
  create(
    @Body() dto: CreateUserDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<PublicUserDto> {
    return this.usersService.create(dto, actor);
  }

  @Get()
  @Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FACILITY_MANAGER)
  @ApiOperation({
    summary: 'List users',
    description:
      'Paginated, searchable and filterable. FACILITY_MANAGER only sees TECHNICIAN and REQUESTER accounts.',
  })
  @ApiOkResponse({ description: 'A page of users plus pagination metadata.' })
  @ApiForbiddenResponse({ description: 'The caller may not list that role.' })
  findAll(
    @Query() query: QueryUsersDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<PaginatedUsers> {
    return this.usersService.findAll(query, actor);
  }

  @Get(':id')
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({ summary: 'Get a user by id' })
  @ApiOkResponse({ description: 'The user.', type: PublicUserDto })
  @ApiBadRequestResponse({ description: 'The id is not a UUID.' })
  @ApiNotFoundResponse({ description: 'No such user.' })
  @ApiForbiddenResponse({ description: 'The caller may not view this account.' })
  findOne(
    @Param('id', uuidParam) id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<PublicUserDto> {
    return this.usersService.findOne(id, actor);
  }

  @Patch(':id')
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({
    summary: 'Update a user profile',
    description:
      'Users may edit their own profile fields. Administrative fields and role changes require a manager with the matching authority; changing your own role is never allowed.',
  })
  @ApiOkResponse({ description: 'The updated user.', type: PublicUserDto })
  @ApiBadRequestResponse({ description: 'Validation failed or no fields were provided.' })
  @ApiConflictResponse({ description: 'The email address is already registered.' })
  @ApiNotFoundResponse({ description: 'No such user.' })
  @ApiForbiddenResponse({ description: 'The caller may not update this account.' })
  update(
    @Param('id', uuidParam) id: string,
    @Body() dto: UpdateUserDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<PublicUserDto> {
    return this.usersService.update(id, dto, actor);
  }

  @Patch(':id/password')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({
    summary: 'Change your own password',
    description:
      'Requires the current password, rejects reusing it, and revokes every refresh-token session.',
  })
  @ApiNoContentResponse({ description: 'Password changed and sessions revoked.' })
  @ApiBadRequestResponse({ description: 'Wrong current password or invalid new password.' })
  @ApiNotFoundResponse({ description: 'No such user.' })
  @ApiForbiddenResponse({ description: 'The caller is changing someone else’s password.' })
  updatePassword(
    @Param('id', uuidParam) id: string,
    @Body() dto: UpdatePasswordDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<void> {
    return this.usersService.updatePassword(id, dto, actor);
  }

  @Patch(':id/status')
  @Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({
    summary: 'Change an account status',
    description:
      'Activate, deactivate or suspend an account. Suspension and deactivation revoke every active session; the last active SUPER_ADMIN cannot be removed.',
  })
  @ApiOkResponse({ description: 'The updated user.', type: PublicUserDto })
  @ApiBadRequestResponse({ description: 'The last active SUPER_ADMIN cannot be deactivated.' })
  @ApiNotFoundResponse({ description: 'No such user.' })
  @ApiForbiddenResponse({ description: 'The caller may not manage this account.' })
  updateStatus(
    @Param('id', uuidParam) id: string,
    @Body() dto: UpdateUserStatusDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<PublicUserDto> {
    return this.usersService.updateStatus(id, dto, actor);
  }

  @Delete(':id')
  @Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({
    summary: 'Deactivate and delete a user',
    description:
      'Soft deletion: the account is deactivated, marked deleted and its sessions are revoked. The last active SUPER_ADMIN cannot be deleted.',
  })
  @ApiNoContentResponse({ description: 'The account was deleted.' })
  @ApiBadRequestResponse({ description: 'The last active SUPER_ADMIN cannot be deleted.' })
  @ApiNotFoundResponse({ description: 'No such user.' })
  @ApiForbiddenResponse({ description: 'The caller may not delete this account.' })
  remove(
    @Param('id', uuidParam) id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<void> {
    return this.usersService.remove(id, actor);
  }
}
