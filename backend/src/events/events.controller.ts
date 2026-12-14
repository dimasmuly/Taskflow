import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiBearerAuth,
  ApiCookieAuth,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { AuthUser } from '../common/auth-user.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { Public } from '../common/decorators/public.decorator.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { Role } from '../users/role.enum.js';
import {
  EventRangeQueryDto,
  ListEventsQueryDto,
  TrackEventsDto,
  TrackEventsResponseDto,
} from './dto/event.dto.js';
import { EventsService } from './events.service.js';

@ApiTags('events')
@Controller('events')
export class EventsController {
  constructor(private readonly events: EventsService) {}

  @Public()
  @Post()
  @HttpCode(202)
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Collect a batch of website events',
    description:
      'Open to anonymous visitors. When the caller is signed in, the user id is taken from the session, not the payload. Re-sending an event with the same eventId is ignored.',
  })
  @ApiAcceptedResponse({ type: TrackEventsResponseDto })
  track(
    @Body() dto: TrackEventsDto,
    @CurrentUser() user: AuthUser | undefined,
    @Headers('user-agent') userAgent?: string,
  ) {
    return this.events.ingest(dto.events, {
      userId: user?.id ?? null,
      userAgent: userAgent ?? null,
    });
  }

  @Get()
  @Roles(Role.ADMIN)
  @ApiBearerAuth()
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Browse raw events, newest first (admin)' })
  list(@Query() query: ListEventsQueryDto) {
    return this.events.list(query);
  }

  @Get('stats')
  @Roles(Role.ADMIN)
  @ApiBearerAuth()
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Aggregated counts for a time range (admin)' })
  stats(@Query() query: EventRangeQueryDto) {
    return this.events.stats(query);
  }
}
