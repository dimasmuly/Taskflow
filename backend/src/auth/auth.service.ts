import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import bcrypt from 'bcryptjs';
import type { JwtPayload } from '../common/auth-user.js';
import { toUserResponse } from '../users/dto/user.dto.js';
import type { User } from '../users/user.entity.js';
import { UsersService } from '../users/users.service.js';
import { BCRYPT_ROUNDS } from './auth.constants.js';
import type { AuthResponseDto, LoginDto, RegisterDto } from './dto/auth.dto.js';

// Compared against when the email is unknown, so a failed login takes the same
// time whether or not the account exists (no user enumeration by timing).
const DUMMY_HASH = bcrypt.hashSync('timing-safe-dummy-password', BCRYPT_ROUNDS);

@Injectable()
export class AuthService {
  constructor(
    private readonly users: UsersService,
    private readonly jwt: JwtService,
  ) {}

  /** Self-registration always creates a member; roles are granted by admins. */
  async register(dto: RegisterDto): Promise<AuthResponseDto> {
    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);
    const user = await this.users.create({
      email: dto.email,
      name: dto.name,
      passwordHash,
    });
    return this.issue(user);
  }

  async login(dto: LoginDto): Promise<AuthResponseDto> {
    const user = await this.users.findByEmailWithPassword(dto.email);
    const valid = await bcrypt.compare(
      dto.password,
      user?.passwordHash ?? DUMMY_HASH,
    );
    if (!user || !valid)
      throw new UnauthorizedException('Invalid email or password');
    return this.issue(user);
  }

  private async issue(user: User): Promise<AuthResponseDto> {
    const payload: JwtPayload = { sub: user.id, role: user.role };
    return {
      user: toUserResponse(user),
      accessToken: await this.jwt.signAsync(payload),
    };
  }
}
