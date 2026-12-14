import { defineConfig } from 'vitest/config';

// The e2e suite runs the real API against dedicated test databases
// (created by docker-compose: see database/postgres/init). Override with
// E2E_DATABASE_URL / E2E_MONGODB_URI when running against other hosts.
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    fileParallelism: false,
    hookTimeout: 60_000,
    testTimeout: 30_000,
    env: {
      NODE_ENV: 'test',
      DATABASE_URL:
        process.env.E2E_DATABASE_URL ??
        'postgres://taskflow:taskflow@localhost:5432/taskflow_test',
      MONGODB_URI: process.env.E2E_MONGODB_URI ?? 'mongodb://localhost:27017/taskflow_test',
      JWT_SECRET: 'e2e-test-secret-that-is-at-least-32-characters',
      JWT_EXPIRES_IN: '1h',
      DB_RUN_MIGRATIONS: 'true',
      CORS_ORIGIN: 'http://localhost:3000',
    },
  },
});
