import { DataSource, type DataSourceOptions } from 'typeorm';
import { Comment } from '../comments/comment.entity.js';
import { Task } from '../tasks/task.entity.js';
import { User } from '../users/user.entity.js';
import { InitialSchema1765700000000 } from './migrations/1765700000000-InitialSchema.js';

// Classes are listed explicitly instead of globbed so the same configuration
// works from TypeScript sources (tsx scripts, tests) and from compiled output.
export const entities = [User, Task, Comment];
export const migrations = [InitialSchema1765700000000];

export function buildDataSourceOptions(url: string): DataSourceOptions {
  return {
    type: 'postgres',
    url,
    entities,
    migrations,
    migrationsTableName: 'migrations',
    synchronize: false,
  };
}

/** Standalone data source for the migration and seed scripts. */
export function createDataSource(url = process.env.DATABASE_URL): DataSource {
  if (!url) throw new Error('DATABASE_URL is not set');
  return new DataSource(buildDataSourceOptions(url));
}
