import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { InjectDataSource } from '@nestjs/typeorm';
import type { Connection } from 'mongoose';
import type { DataSource } from 'typeorm';
import { Public } from '../common/decorators/public.decorator.js';

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(
    @InjectDataSource() private readonly postgres: DataSource,
    @InjectConnection() private readonly mongo: Connection,
  ) {}

  @Public()
  @SkipThrottle()
  @Get()
  @ApiOperation({ summary: 'Liveness of the API and both databases' })
  async check() {
    const [postgres, mongo] = await Promise.all([
      this.postgres
        .query('SELECT 1')
        .then(() => 'up')
        .catch(() => 'down'),
      (
        this.mongo.db?.admin().ping() ??
        Promise.reject(new Error('not connected'))
      )
        .then(() => 'up')
        .catch(() => 'down'),
    ]);
    const body = {
      status: postgres === 'up' && mongo === 'up' ? 'ok' : 'error',
      postgres,
      mongo,
    };
    if (body.status !== 'ok') throw new ServiceUnavailableException(body);
    return body;
  }
}
