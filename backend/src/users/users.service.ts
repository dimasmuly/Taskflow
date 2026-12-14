import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { AuthUser } from '../common/auth-user.js';
import { paginate, type Paginated } from '../common/dto/pagination.dto.js';
import { escapeLike } from '../common/utils.js';
import {
  type ListUsersQueryDto,
  toUserResponse,
  type UserResponseDto,
} from './dto/user.dto.js';
import { Role } from './role.enum.js';
import { User } from './user.entity.js';

const PG_UNIQUE_VIOLATION = '23505';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User) private readonly repo: Repository<User>,
  ) {}

  async findAuthUser(id: string): Promise<AuthUser | null> {
    return this.repo.findOne({
      where: { id },
      select: { id: true, email: true, name: true, role: true },
    });
  }

  /** Includes the password hash: only for credential checks. */
  findByEmailWithPassword(email: string): Promise<User | null> {
    return this.repo
      .createQueryBuilder('u')
      .addSelect('u.passwordHash')
      .where('u.email = :email', { email: email.toLowerCase() })
      .getOne();
  }

  async create(input: {
    email: string;
    name: string;
    passwordHash: string;
    role?: Role;
  }): Promise<User> {
    try {
      return await this.repo.save(
        this.repo.create({
          email: input.email.toLowerCase(),
          name: input.name,
          passwordHash: input.passwordHash,
          role: input.role ?? Role.MEMBER,
        }),
      );
    } catch (err) {
      if ((err as { code?: string }).code === PG_UNIQUE_VIOLATION) {
        throw new ConflictException(
          'An account with this email already exists',
        );
      }
      throw err;
    }
  }

  async list(query: ListUsersQueryDto): Promise<Paginated<UserResponseDto>> {
    const qb = this.repo.createQueryBuilder('u');
    if (query.q) {
      qb.andWhere('(u.name ILIKE :q OR u.email ILIKE :q)', {
        q: `%${escapeLike(query.q)}%`,
      });
    }
    if (query.role) qb.andWhere('u.role = :role', { role: query.role });
    const [rows, total] = await qb
      .orderBy('u.name', 'ASC')
      .skip((query.page - 1) * query.limit)
      .take(query.limit)
      .getManyAndCount();
    return paginate(rows.map(toUserResponse), total, query);
  }

  async updateRole(
    actor: AuthUser,
    id: string,
    role: Role,
  ): Promise<UserResponseDto> {
    if (actor.id === id && role !== Role.ADMIN) {
      // Prevents the last admin from locking everyone out by accident.
      throw new BadRequestException('Admins cannot change their own role');
    }
    const user = await this.repo.findOneBy({ id });
    if (!user) throw new NotFoundException('User not found');
    user.role = role;
    return toUserResponse(await this.repo.save(user));
  }

  exists(id: string): Promise<boolean> {
    return this.repo.existsBy({ id });
  }
}
