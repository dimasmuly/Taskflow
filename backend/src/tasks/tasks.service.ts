import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository, type SelectQueryBuilder } from 'typeorm';
import { Comment } from '../comments/comment.entity.js';
import type { AuthUser } from '../common/auth-user.js';
import { paginate, type Paginated } from '../common/dto/pagination.dto.js';
import { escapeLike } from '../common/utils.js';
import { isElevated } from '../users/role.enum.js';
import { UsersService } from '../users/users.service.js';
import type {
  CreateTaskDto,
  ListTasksQueryDto,
  TaskResponseDto,
  TaskSortField,
  TaskSummaryDto,
  UpdateTaskDto,
} from './dto/task.dto.js';
import { TaskAccess } from './task-access.js';
import { Task } from './task.entity.js';
import { checkStatusTransition, TaskStatus } from './task.enums.js';

const SORT_COLUMNS: Record<TaskSortField, string> = {
  createdAt: 'task.createdAt',
  updatedAt: 'task.updatedAt',
  dueDate: 'task.dueDate',
  priority: 'task.priority',
  status: 'task.status',
  title: 'task.title',
};

@Injectable()
export class TasksService {
  constructor(
    @InjectRepository(Task) private readonly tasks: Repository<Task>,
    @InjectRepository(Comment) private readonly comments: Repository<Comment>,
    private readonly users: UsersService,
  ) {}

  async list(
    user: AuthUser,
    query: ListTasksQueryDto,
  ): Promise<Paginated<TaskResponseDto>> {
    const qb = this.visibleTo(user);

    if (query.q) {
      qb.andWhere('(task.title ILIKE :q OR task.description ILIKE :q)', {
        q: `%${escapeLike(query.q)}%`,
      });
    }
    if (query.status?.length)
      qb.andWhere('task.status IN (:...status)', { status: query.status });
    if (query.priority?.length) {
      qb.andWhere('task.priority IN (:...priority)', {
        priority: query.priority,
      });
    }
    if (query.assigneeId === 'unassigned')
      qb.andWhere('task.assigneeId IS NULL');
    else if (query.assigneeId) {
      qb.andWhere('task.assigneeId = :assigneeId', {
        assigneeId: query.assigneeId === 'me' ? user.id : query.assigneeId,
      });
    }
    if (query.creatorId) {
      qb.andWhere('task.creatorId = :creatorId', {
        creatorId: query.creatorId === 'me' ? user.id : query.creatorId,
      });
    }
    if (query.dueFrom)
      qb.andWhere('task.dueDate >= :dueFrom', { dueFrom: query.dueFrom });
    if (query.dueTo)
      qb.andWhere('task.dueDate <= :dueTo', { dueTo: query.dueTo });

    const order = query.sortOrder === 'asc' ? 'ASC' : 'DESC';
    // Only due_date is nullable: tasks without one go last in either direction.
    const nulls = query.sortBy === 'dueDate' ? 'NULLS LAST' : undefined;
    qb.orderBy(SORT_COLUMNS[query.sortBy], order, nulls)
      // Tie-breaker keeps pages stable when many rows share the sort value.
      .addOrderBy('task.id', order);

    // Only many-to-one joins, so OFFSET/LIMIT cannot cut a task in half.
    const [rows, total] = await qb
      .offset((query.page - 1) * query.limit)
      .limit(query.limit)
      .getManyAndCount();

    return paginate(await this.present(user, rows), total, query);
  }

  async summary(user: AuthUser): Promise<TaskSummaryDto> {
    const rows = await this.visibleTo(user, false)
      .select('task.status', 'status')
      .addSelect('COUNT(*)::int', 'count')
      .addSelect(
        `COUNT(*) FILTER (WHERE task.dueDate < CURRENT_DATE AND task.status <> 'done')::int`,
        'overdue',
      )
      .groupBy('task.status')
      .getRawMany<{ status: TaskStatus; count: number; overdue: number }>();

    const byStatus = Object.fromEntries(
      Object.values(TaskStatus).map((s) => [s, 0]),
    ) as Record<TaskStatus, number>;
    let total = 0;
    let overdue = 0;
    for (const row of rows) {
      byStatus[row.status] = row.count;
      total += row.count;
      overdue += row.overdue;
    }
    return { total, byStatus, overdue };
  }

  async findOne(user: AuthUser, id: string): Promise<TaskResponseDto> {
    const [presented] = await this.present(user, [
      await this.getVisible(user, id),
    ]);
    return presented;
  }

  async create(user: AuthUser, dto: CreateTaskDto): Promise<TaskResponseDto> {
    if (dto.assigneeId) await this.assertUserExists(dto.assigneeId);
    const saved = await this.tasks.save(
      this.tasks.create({
        title: dto.title,
        description: dto.description ?? '',
        status: dto.status ?? TaskStatus.TODO,
        priority: dto.priority,
        dueDate: dto.dueDate ?? null,
        assigneeId: dto.assigneeId ?? null,
        creatorId: user.id,
      }),
    );
    return this.findOne(user, saved.id);
  }

  async update(
    user: AuthUser,
    id: string,
    dto: UpdateTaskDto,
  ): Promise<TaskResponseDto> {
    const task = await this.getVisible(user, id);

    const { status, ...fields } = dto;
    const changesFields = Object.values(fields).some((v) => v !== undefined);
    if (changesFields && !TaskAccess.canEdit(user, task)) {
      throw new ForbiddenException(
        'Only the creator, a manager or an admin can edit this task; assignees can change its status',
      );
    }

    if (status !== undefined) {
      const reason = checkStatusTransition(task.status, status, user, task);
      if (reason) throw new BadRequestException(reason);
      task.status = status;
    }
    if (fields.assigneeId) await this.assertUserExists(fields.assigneeId);

    if (fields.title !== undefined) task.title = fields.title;
    if (fields.description !== undefined) task.description = fields.description;
    if (fields.priority !== undefined) task.priority = fields.priority;
    if (fields.dueDate !== undefined) task.dueDate = fields.dueDate;
    if (fields.assigneeId !== undefined) task.assigneeId = fields.assigneeId;

    // Relations are dropped so TypeORM saves the FK columns set above.
    delete task.creator;
    delete task.assignee;
    await this.tasks.save(task);
    return this.findOne(user, id);
  }

  async remove(user: AuthUser, id: string): Promise<void> {
    const task = await this.getVisible(user, id);
    if (!TaskAccess.canDelete(user, task)) {
      throw new ForbiddenException(
        'Only the creator, a manager or an admin can delete this task',
      );
    }
    await this.tasks.delete({ id });
  }

  /** Loads a task the user may see. Hidden tasks are reported as missing. */
  async getVisible(user: AuthUser, id: string): Promise<Task> {
    const task = await this.visibleTo(user)
      .andWhere('task.id = :id', { id })
      .getOne();
    if (!task) throw new NotFoundException('Task not found');
    return task;
  }

  private visibleTo(
    user: AuthUser,
    withPeople = true,
  ): SelectQueryBuilder<Task> {
    const qb = this.tasks.createQueryBuilder('task');
    if (withPeople) {
      qb.leftJoin('task.creator', 'creator')
        .addSelect(['creator.id', 'creator.name', 'creator.email'])
        .leftJoin('task.assignee', 'assignee')
        .addSelect(['assignee.id', 'assignee.name', 'assignee.email']);
    }
    if (!isElevated(user.role)) {
      qb.where('(task.creatorId = :uid OR task.assigneeId = :uid)', {
        uid: user.id,
      });
    }
    return qb;
  }

  /** One grouped query for the comment counts of a whole page. */
  private async present(
    user: AuthUser,
    tasks: Task[],
  ): Promise<TaskResponseDto[]> {
    const counts = new Map<string, number>();
    if (tasks.length) {
      const rows = await this.comments
        .createQueryBuilder('c')
        .select('c.taskId', 'taskId')
        .addSelect('COUNT(*)::int', 'count')
        .where({ taskId: In(tasks.map((t) => t.id)) })
        .groupBy('c.taskId')
        .getRawMany<{ taskId: string; count: number }>();
      rows.forEach((r) => counts.set(r.taskId, r.count));
    }

    return tasks.map((t) => ({
      id: t.id,
      title: t.title,
      description: t.description,
      status: t.status,
      priority: t.priority,
      dueDate: t.dueDate,
      creator: t.creator
        ? { id: t.creator.id, name: t.creator.name, email: t.creator.email }
        : { id: t.creatorId, name: 'Unknown', email: '' },
      assignee: t.assignee
        ? { id: t.assignee.id, name: t.assignee.name, email: t.assignee.email }
        : null,
      commentCount: counts.get(t.id) ?? 0,
      permissions: {
        canEdit: TaskAccess.canEdit(user, t),
        canDelete: TaskAccess.canDelete(user, t),
        allowedStatuses: TaskAccess.allowedStatuses(user, t),
      },
      createdAt: t.createdAt,
      updatedAt: t.updatedAt,
    }));
  }

  private async assertUserExists(id: string): Promise<void> {
    if (!(await this.users.exists(id))) {
      throw new BadRequestException('The selected assignee does not exist');
    }
  }
}
