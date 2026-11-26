import { NotFoundException } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { UserRole } from '../common/enums/user-role.enum.js';
import { UserStatus } from '../common/enums/user-status.enum.js';
import { UsersController } from './users.controller.js';
import { UsersService } from './users.service.js';

describe('UsersController', () => {
  let controller: UsersController;
  let usersService: {
    create: ReturnType<typeof vi.fn>;
    findAll: ReturnType<typeof vi.fn>;
    findOne: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    updatePassword: ReturnType<typeof vi.fn>;
    updateStatus: ReturnType<typeof vi.fn>;
    remove: ReturnType<typeof vi.fn>;
  };

  const actor = {
    id: 'admin-id',
    email: 'admin@fixtrack.test',
    firstName: 'Ada',
    lastName: 'Admin',
    role: UserRole.ADMIN,
  };
  const targetId = '9f4b1c1e-1f1a-4c1e-9c1e-111111111111';

  beforeEach(async () => {
    usersService = {
      create: vi.fn(),
      findAll: vi.fn(),
      findOne: vi.fn(),
      update: vi.fn(),
      updatePassword: vi.fn(),
      updateStatus: vi.fn(),
      remove: vi.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [UsersController],
      providers: [{ provide: UsersService, useValue: usersService }],
    }).compile();

    controller = module.get<UsersController>(UsersController);
  });

  it('creates a user with the caller as actor', async () => {
    const dto = {
      firstName: 'Tia',
      lastName: 'Tech',
      email: 'tech@fixtrack.test',
      password: 'Str0ng!Passw0rd',
      role: UserRole.TECHNICIAN,
    };
    usersService.create.mockResolvedValue({ id: 'new-id' });

    await controller.create(dto, actor);

    expect(usersService.create).toHaveBeenCalledWith(dto, actor);
  });

  it('lists users with the query and actor', async () => {
    const query = { page: 1, limit: 20, sortBy: 'createdAt', sortOrder: 'desc' } as never;
    usersService.findAll.mockResolvedValue({ data: [], meta: {} });

    await controller.findAll(query, actor);

    expect(usersService.findAll).toHaveBeenCalledWith(query, actor);
  });

  it('fetches a user by id with the actor', async () => {
    usersService.findOne.mockResolvedValue({ id: targetId });

    await controller.findOne(targetId, actor);

    expect(usersService.findOne).toHaveBeenCalledWith(targetId, actor);
  });

  it('updates a user', async () => {
    usersService.update.mockResolvedValue({ id: targetId });

    await controller.update(targetId, { firstName: 'Tiana' }, actor);

    expect(usersService.update).toHaveBeenCalledWith(
      targetId,
      { firstName: 'Tiana' },
      actor,
    );
  });

  it('changes a password', async () => {
    usersService.updatePassword.mockResolvedValue(undefined);

    await controller.updatePassword(
      targetId,
      { currentPassword: 'Str0ng!Passw0rd', newPassword: 'N3w!Passw0rd' },
      actor,
    );

    expect(usersService.updatePassword).toHaveBeenCalledWith(
      targetId,
      { currentPassword: 'Str0ng!Passw0rd', newPassword: 'N3w!Passw0rd' },
      actor,
    );
  });

  it('changes an account status', async () => {
    usersService.updateStatus.mockResolvedValue({ id: targetId });

    await controller.updateStatus(targetId, { status: UserStatus.SUSPENDED }, actor);

    expect(usersService.updateStatus).toHaveBeenCalledWith(
      targetId,
      { status: UserStatus.SUSPENDED },
      actor,
    );
  });

  it('deletes a user', async () => {
    usersService.remove.mockResolvedValue(undefined);

    await controller.remove(targetId, actor);

    expect(usersService.remove).toHaveBeenCalledWith(targetId, actor);
  });

  it('propagates service errors', async () => {
    usersService.findOne.mockRejectedValue(new NotFoundException('User not found'));

    await expect(controller.findOne(targetId, actor)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
