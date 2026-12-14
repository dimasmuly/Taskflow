import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsArray,
  IsDateString,
  IsEnum,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination.dto.js';
import { toArray } from '../../common/utils.js';
import { TaskPriority, TaskStatus } from '../task.enums.js';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

export class CreateTaskDto {
  @ApiProperty({ maxLength: 200, example: 'Prepare sprint demo' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title: string;

  @ApiPropertyOptional({ maxLength: 10000 })
  @IsOptional()
  @IsString()
  @MaxLength(10000)
  description?: string;

  @ApiPropertyOptional({ enum: [TaskStatus.TODO, TaskStatus.IN_PROGRESS] })
  @IsOptional()
  @IsIn([TaskStatus.TODO, TaskStatus.IN_PROGRESS], {
    message: 'a new task must start as todo or in_progress',
  })
  status?: TaskStatus;

  @ApiPropertyOptional({ enum: TaskPriority })
  @IsOptional()
  @IsEnum(TaskPriority)
  priority?: TaskPriority;

  @ApiPropertyOptional({ example: '2026-12-31', nullable: true })
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @Matches(DATE_ONLY, { message: 'dueDate must be YYYY-MM-DD' })
  @IsDateString({ strict: true })
  dueDate?: string | null;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsUUID()
  assigneeId?: string | null;
}

export class UpdateTaskDto {
  @ApiPropertyOptional({ maxLength: 200 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title?: string;

  @ApiPropertyOptional({ maxLength: 10000 })
  @IsOptional()
  @IsString()
  @MaxLength(10000)
  description?: string;

  @ApiPropertyOptional({
    enum: TaskStatus,
    description:
      'Must follow the workflow: todo → in_progress → in_review → done',
  })
  @IsOptional()
  @IsEnum(TaskStatus)
  status?: TaskStatus;

  @ApiPropertyOptional({ enum: TaskPriority })
  @IsOptional()
  @IsEnum(TaskPriority)
  priority?: TaskPriority;

  @ApiPropertyOptional({ example: '2026-12-31', nullable: true })
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @Matches(DATE_ONLY, { message: 'dueDate must be YYYY-MM-DD' })
  @IsDateString({ strict: true })
  dueDate?: string | null;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsUUID()
  assigneeId?: string | null;
}

export const TASK_SORT_FIELDS = [
  'createdAt',
  'updatedAt',
  'dueDate',
  'priority',
  'status',
  'title',
] as const;
export type TaskSortField = (typeof TASK_SORT_FIELDS)[number];

export class ListTasksQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Searches title and description' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({
    enum: TaskStatus,
    isArray: true,
    description: 'Comma-separated or repeated',
  })
  @IsOptional()
  @Transform(toArray)
  @IsArray()
  @IsEnum(TaskStatus, { each: true })
  status?: TaskStatus[];

  @ApiPropertyOptional({ enum: TaskPriority, isArray: true })
  @IsOptional()
  @Transform(toArray)
  @IsArray()
  @IsEnum(TaskPriority, { each: true })
  priority?: TaskPriority[];

  @ApiPropertyOptional({ description: 'A user id, "me" or "unassigned"' })
  @IsOptional()
  @ValidateIf((_, v) => v !== 'me' && v !== 'unassigned')
  @IsUUID()
  assigneeId?: string;

  @ApiPropertyOptional({ description: 'A user id or "me"' })
  @IsOptional()
  @ValidateIf((_, v) => v !== 'me')
  @IsUUID()
  creatorId?: string;

  @ApiPropertyOptional({
    example: '2026-01-01',
    description: 'Due on or after',
  })
  @IsOptional()
  @Matches(DATE_ONLY)
  dueFrom?: string;

  @ApiPropertyOptional({
    example: '2026-12-31',
    description: 'Due on or before',
  })
  @IsOptional()
  @Matches(DATE_ONLY)
  dueTo?: string;

  @ApiPropertyOptional({ enum: TASK_SORT_FIELDS, default: 'createdAt' })
  @IsOptional()
  @IsIn(TASK_SORT_FIELDS)
  sortBy: TaskSortField = 'createdAt';

  @ApiPropertyOptional({ enum: ['asc', 'desc'], default: 'desc' })
  @IsOptional()
  @IsIn(['asc', 'desc'])
  sortOrder: 'asc' | 'desc' = 'desc';
}

export class UserSummaryDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
  @ApiProperty() email: string;
}

export class TaskPermissionsDto {
  @ApiProperty({
    description: 'May edit title, description, priority, due date, assignee',
  })
  canEdit: boolean;
  @ApiProperty() canDelete: boolean;
  @ApiProperty({
    enum: TaskStatus,
    isArray: true,
    description: 'Statuses this user may move the task to',
  })
  allowedStatuses: TaskStatus[];
}

export class TaskResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() title: string;
  @ApiProperty() description: string;
  @ApiProperty({ enum: TaskStatus }) status: TaskStatus;
  @ApiProperty({ enum: TaskPriority }) priority: TaskPriority;
  @ApiProperty({ nullable: true, type: String, example: '2026-12-31' })
  dueDate: string | null;
  @ApiProperty({ type: UserSummaryDto }) creator: UserSummaryDto;
  @ApiProperty({ type: UserSummaryDto, nullable: true })
  assignee: UserSummaryDto | null;
  @ApiProperty() commentCount: number;
  @ApiProperty({ type: TaskPermissionsDto }) permissions: TaskPermissionsDto;
  @ApiProperty() createdAt: Date;
  @ApiProperty() updatedAt: Date;
}

export class TaskSummaryDto {
  @ApiProperty() total: number;
  @ApiProperty({ example: { todo: 3, in_progress: 2, in_review: 1, done: 4 } })
  byStatus: Record<TaskStatus, number>;
  @ApiProperty({ description: 'Open tasks whose due date has passed' })
  overdue: number;
}
