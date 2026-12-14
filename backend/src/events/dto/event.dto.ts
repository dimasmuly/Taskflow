import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsISO8601,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  registerDecorator,
  ValidateNested,
  type ValidationOptions,
} from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination.dto.js';

export const MAX_PROPERTIES_BYTES = 4096;
export const MAX_EVENTS_PER_BATCH = 50;
export const EVENT_NAME_PATTERN = /^[a-z][a-z0-9_]{1,63}$/;

/** Keeps a single event's free-form properties small and flat-ish. */
function MaxJsonSize(bytes: number, options?: ValidationOptions) {
  return (object: object, propertyName: string) =>
    registerDecorator({
      name: 'maxJsonSize',
      target: object.constructor,
      propertyName,
      options: {
        message: `${propertyName} must be at most ${bytes} bytes of JSON`,
        ...options,
      },
      validator: {
        validate: (value: unknown) =>
          value === undefined ||
          Buffer.byteLength(JSON.stringify(value)) <= bytes,
      },
    });
}

export class TrackEventDto {
  @ApiProperty({
    format: 'uuid',
    description: 'Client-generated, used to drop duplicates',
  })
  @IsUUID()
  eventId: string;

  @ApiProperty({ example: 'task_created', pattern: EVENT_NAME_PATTERN.source })
  @Matches(EVENT_NAME_PATTERN, {
    message: 'name must be snake_case, 2-64 characters',
  })
  name: string;

  @ApiProperty({ example: '2026-12-14T10:00:00.000Z' })
  @IsISO8601({ strict: true })
  occurredAt: string;

  @ApiProperty({ maxLength: 64 })
  @IsString()
  @MaxLength(64)
  anonymousId: string;

  @ApiProperty({ maxLength: 64 })
  @IsString()
  @MaxLength(64)
  sessionId: string;

  @ApiPropertyOptional({ example: '/tasks' })
  @IsOptional()
  @IsString()
  @MaxLength(2048)
  path?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2048)
  referrer?: string;

  @ApiPropertyOptional({ example: { taskId: '…', priority: 'high' } })
  @IsOptional()
  @IsObject()
  @MaxJsonSize(MAX_PROPERTIES_BYTES)
  properties?: Record<string, unknown>;
}

export class TrackEventsDto {
  @ApiProperty({ type: [TrackEventDto], maxItems: MAX_EVENTS_PER_BATCH })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_EVENTS_PER_BATCH)
  @ValidateNested({ each: true })
  @Type(() => TrackEventDto)
  events: TrackEventDto[];
}

export class TrackEventsResponseDto {
  @ApiProperty({ description: 'Newly stored events' }) accepted: number;
  @ApiProperty({
    description: 'Already stored (retried) events that were ignored',
  })
  duplicates: number;
}

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class EventRangeQueryDto {
  @ApiPropertyOptional({
    description: 'ISO date-time, inclusive. Default: 7 days ago',
  })
  @IsOptional()
  @IsISO8601()
  from?: string;

  @ApiPropertyOptional({
    description: 'ISO date-time, exclusive. Default: now',
  })
  @IsOptional()
  @IsISO8601()
  to?: string;
}

export class ListEventsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(64)
  name?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() userId?: string;
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(64)
  sessionId?: string;
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(64)
  anonymousId?: string;
  @ApiPropertyOptional() @IsOptional() @IsISO8601() from?: string;
  @ApiPropertyOptional() @IsOptional() @IsISO8601() to?: string;
}
