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
import { PaginationQueryDto } from '../common/dto/pagination.dto.js';
import { CommentsService } from './comments.service.js';
import {
  CommentResponseDto,
  CreateCommentDto,
  UpdateCommentDto,
} from './dto/comment.dto.js';

@ApiTags('comments')
@ApiBearerAuth()
@ApiCookieAuth()
@Controller()
export class CommentsController {
  constructor(private readonly comments: CommentsService) {}

  @Get('tasks/:taskId/comments')
  @ApiOperation({ summary: "List a task's comments, oldest first" })
  list(
    @CurrentUser() user: AuthUser,
    @Param('taskId', ParseUUIDPipe) taskId: string,
    @Query() query: PaginationQueryDto,
  ) {
    return this.comments.list(user, taskId, query);
  }

  @Post('tasks/:taskId/comments')
  @ApiOperation({ summary: 'Comment on a task you can see' })
  @ApiOkResponse({ type: CommentResponseDto })
  create(
    @CurrentUser() user: AuthUser,
    @Param('taskId', ParseUUIDPipe) taskId: string,
    @Body() dto: CreateCommentDto,
  ) {
    return this.comments.create(user, taskId, dto.body);
  }

  @Patch('comments/:id')
  @ApiOperation({ summary: 'Edit your own comment' })
  @ApiOkResponse({ type: CommentResponseDto })
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCommentDto,
  ) {
    return this.comments.update(user, id, dto.body);
  }

  @Delete('comments/:id')
  @ApiOperation({ summary: 'Delete a comment (author, manager or admin)' })
  @HttpCode(204)
  @ApiNoContentResponse()
  remove(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.comments.remove(user, id);
  }
}
