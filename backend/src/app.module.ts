import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from './auth/auth.module.js';
import { CommentsModule } from './comments/comments.module.js';
import { RateLimitModule } from './common/rate-limit.module.js';
import { validateEnv } from './config/env.validation.js';
import { buildDataSourceOptions } from './database/data-source.js';
import { EventsModule } from './events/events.module.js';
import { HealthModule } from './health/health.module.js';
import { TasksModule } from './tasks/tasks.module.js';
import { UsersModule } from './users/users.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      validate: validateEnv,
    }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        ...buildDataSourceOptions(config.getOrThrow<string>('DATABASE_URL')),
        migrationsRun: config.get<boolean>('DB_RUN_MIGRATIONS', true),
        extra: { max: 10 },
      }),
    }),
    MongooseModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        uri: config.getOrThrow<string>('MONGODB_URI'),
        // Build the TTL and query indexes declared on the schemas.
        autoIndex: true,
      }),
    }),
    RateLimitModule,
    AuthModule,
    UsersModule,
    TasksModule,
    CommentsModule,
    EventsModule,
    HealthModule,
  ],
})
export class AppModule {}
