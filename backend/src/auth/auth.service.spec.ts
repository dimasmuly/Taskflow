import { UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import bcrypt from 'bcryptjs';
import { Role } from '../users/role.enum.js';
import type { User } from '../users/user.entity.js';
import { UsersService } from '../users/users.service.js';
import { durationToMs } from './auth.controller.js';
import { AuthService } from './auth.service.js';

describe('AuthService', () => {
  let auth: AuthService;
  const users = { create: vi.fn(), findByEmailWithPassword: vi.fn() };
  const jwt = { signAsync: vi.fn().mockResolvedValue('signed.jwt.token') };

  const stored: User = {
    id: 'u1',
    email: 'jane@test.dev',
    name: 'Jane',
    role: Role.MEMBER,
    passwordHash: bcrypt.hashSync('Password123!', 4),
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: UsersService, useValue: users },
        { provide: JwtService, useValue: jwt },
      ],
    }).compile();
    auth = moduleRef.get(AuthService);
  });

  it('hashes the password on registration and never returns it', async () => {
    users.create.mockImplementation(
      async (input: { passwordHash: string }) => ({
        ...stored,
        passwordHash: input.passwordHash,
      }),
    );

    const result = await auth.register({
      email: 'jane@test.dev',
      name: 'Jane',
      password: 'Password123!',
    });

    const { passwordHash } = users.create.mock.calls[0][0] as {
      passwordHash: string;
    };
    expect(passwordHash).not.toBe('Password123!');
    expect(await bcrypt.compare('Password123!', passwordHash)).toBe(true);
    expect(result.user).not.toHaveProperty('passwordHash');
    expect(result.accessToken).toBe('signed.jwt.token');
    expect(jwt.signAsync).toHaveBeenCalledWith({
      sub: 'u1',
      role: Role.MEMBER,
    });
  });

  it('signs in with the right password', async () => {
    users.findByEmailWithPassword.mockResolvedValue(stored);
    const result = await auth.login({
      email: 'jane@test.dev',
      password: 'Password123!',
    });
    expect(result.user.email).toBe('jane@test.dev');
  });

  it('gives the same error for a wrong password and an unknown email', async () => {
    users.findByEmailWithPassword.mockResolvedValueOnce(stored);
    await expect(
      auth.login({ email: 'jane@test.dev', password: 'nope' }),
    ).rejects.toThrow(new UnauthorizedException('Invalid email or password'));
    users.findByEmailWithPassword.mockResolvedValueOnce(null);
    await expect(
      auth.login({ email: 'ghost@test.dev', password: 'nope' }),
    ).rejects.toThrow(new UnauthorizedException('Invalid email or password'));
  });
});

describe('durationToMs', () => {
  it.each([
    ['30s', 30_000],
    ['15m', 900_000],
    ['12h', 43_200_000],
    ['1d', 86_400_000],
    ['3600', 3_600_000],
  ])('converts %s', (input, expected) => {
    expect(durationToMs(input)).toBe(expected);
  });
});
