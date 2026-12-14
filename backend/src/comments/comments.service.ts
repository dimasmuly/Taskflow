import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { AuthUser } from '../common/auth-user.js';
import {
  paginate,
  type Paginated,
  type PaginationQueryDto,
} from '../common/dto/pagination.dto.js';
import { TasksService } from '../tasks/tasks.service.js';
import { isElevated } from '../users/role.enum.js';
import { Comment } from './comment.entity.js';
import type { CommentResponseDto } from './dto/comment.dto.js';

/**
 * Comments inherit the visibility of their task: anyone who can see a task
 * can read and add comments. Only the author edits a comment; the author or a
 * manager/admin can delete it (moderation).
 */
@Injectable()
export class CommentsService {
  constructor(
    @InjectRepository(Comment) private readonly repo: Repository<Comment>,
    private readonly tasks: TasksService,
  ) {}

  async list(
    user: AuthUser,
    taskId: string,
    query: PaginationQueryDto,
  ): Promise<Paginated<CommentResponseDto>> {
    await this.tasks.getVisible(user, taskId);
    const [rows, total] = await this.withAuthor()
      .where('c.taskId = :taskId', { taskId })
      .orderBy('c.createdAt', 'ASC')
      .addOrderBy('c.id', 'ASC')
      .offset((query.page - 1) * query.limit)
      .limit(query.limit)
      .getManyAndCount();
    return paginate(
      rows.map((c) => this.present(user, c)),
      total,
      query,
    );
  }

  async create(
    user: AuthUser,
    taskId: string,
    body: string,
  ): Promise<CommentResponseDto> {
    await this.tasks.getVisible(user, taskId);
    const saved = await this.repo.save(
      this.repo.create({ taskId, authorId: user.id, body }),
    );
    return this.present(user, await this.load(saved.id));
  }

  async update(
    user: AuthUser,
    id: string,
    body: string,
  ): Promise<CommentResponseDto> {
    const comment = await this.getVisible(user, id);
    if (comment.authorId !== user.id) {
      throw new ForbiddenException('Only the author can edit a comment');
    }
    await this.repo.update({ id }, { body });
    return this.present(user, await this.load(id));
  }

  async remove(user: AuthUser, id: string): Promise<void> {
    const comment = await this.getVisible(user, id);
    if (comment.authorId !== user.id && !isElevated(user.role)) {
      throw new ForbiddenException(
        'Only the author, a manager or an admin can delete a comment',
      );
    }
    await this.repo.delete({ id });
  }

  private async getVisible(user: AuthUser, id: string): Promise<Comment> {
    const comment = await this.repo.findOneBy({ id });
    if (!comment) throw new NotFoundException('Comment not found');
    // Throws 404 if the caller cannot see the task the comment belongs to.
    await this.tasks.getVisible(user, comment.taskId);
    return comment;
  }

  private withAuthor() {
    return this.repo
      .createQueryBuilder('c')
      .leftJoin('c.author', 'author')
      .addSelect(['author.id', 'author.name', 'author.email']);
  }

  private async load(id: string): Promise<Comment> {
    return this.withAuthor().where('c.id = :id', { id }).getOneOrFail();
  }

  private present(user: AuthUser, c: Comment): CommentResponseDto {
    return {
      id: c.id,
      taskId: c.taskId,
      body: c.body,
      author: c.author
        ? { id: c.author.id, name: c.author.name, email: c.author.email }
        : { id: c.authorId, name: 'Unknown', email: '' },
      canEdit: c.authorId === user.id,
      canDelete: c.authorId === user.id || isElevated(user.role),
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
    };
  }
}
