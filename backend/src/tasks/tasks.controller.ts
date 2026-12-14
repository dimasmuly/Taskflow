import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCookieAuth,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { AuthUser } from '../common/auth-user.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import {
  CreateTaskDto,
  ListTasksQueryDto,
  TaskResponseDto,
  TaskSummaryDto,
  UpdateTaskDto,
} from './dto/task.dto.js';
import { TasksService } from './tasks.service.js';

@ApiTags('tasks')
@ApiBearerAuth()
@ApiCookieAuth()
@Controller('tasks')
export class TasksController {
  constructor(private readonly tasks: TasksService) {}

  @Get()
  @ApiOperation({
    summary: 'List tasks visible to the caller',
    description:
      'Members see tasks they created or are assigned to; managers and admins see all. Supports search, filters, sorting and pagination.',
  })
  list(@CurrentUser() user: AuthUser, @Query() query: ListTasksQueryDto) {
    return this.tasks.list(user, query);
  }

  @Get('summary')
  @ApiOperation({
    summary: 'Counts by status for the tasks visible to the caller',
  })
  @ApiOkResponse({ type: TaskSummaryDto })
  summary(@CurrentUser() user: AuthUser) {
    return this.tasks.summary(user);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get one task (404 if it does not exist or is not visible)' })
  @ApiOkResponse({ type: TaskResponseDto })
  findOne(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.tasks.findOne(user, id);
  }

  @Post()
  @ApiOperation({ summary: 'Create a task; the caller becomes its creator' })
  @ApiOkResponse({ type: TaskResponseDto })
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateTaskDto) {
    return this.tasks.create(user, dto);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Update fields and/or move the task along its workflow',
  })
  @ApiOkResponse({ type: TaskResponseDto })
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTaskDto,
  ) {
    return this.tasks.update(user, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a task and its comments (creator, manager or admin)' })
  @ApiNoContentResponse()
  remove(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.tasks.remove(user, id);
  }
}
