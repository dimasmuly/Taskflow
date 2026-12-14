import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Initial relational schema: users, tasks and comments.
 *
 * Indexes follow the API's access patterns:
 * - members list tasks they created or are assigned to, newest first
 *   -> (creator_id, created_at) and (assignee_id, created_at)
 * - filtering by status / priority / due date
 * - free-text search on title and description with ILIKE '%term%'
 *   -> pg_trgm GIN indexes (a B-tree cannot serve a leading wildcard)
 * - comments are always read per task in chronological order
 *   -> (task_id, created_at)
 */
export class InitialSchema1765700000000 implements MigrationInterface {
  name = 'InitialSchema1765700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS pg_trgm`);

    await queryRunner.query(
      `CREATE TYPE "user_role" AS ENUM ('admin', 'manager', 'member')`,
    );
    await queryRunner.query(
      `CREATE TYPE "task_status" AS ENUM ('todo', 'in_progress', 'in_review', 'done')`,
    );
    await queryRunner.query(
      `CREATE TYPE "task_priority" AS ENUM ('low', 'medium', 'high', 'urgent')`,
    );

    await queryRunner.query(`
      CREATE TABLE "users" (
        "id"            uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
        "email"         varchar(255) NOT NULL,
        "name"          varchar(100) NOT NULL,
        "password_hash" varchar(255) NOT NULL,
        "role"          "user_role"  NOT NULL DEFAULT 'member',
        "created_at"    timestamptz  NOT NULL DEFAULT now(),
        "updated_at"    timestamptz  NOT NULL DEFAULT now(),
        CONSTRAINT "uq_users_email" UNIQUE ("email"),
        CONSTRAINT "chk_users_email_lowercase" CHECK ("email" = lower("email"))
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "tasks" (
        "id"          uuid            PRIMARY KEY DEFAULT gen_random_uuid(),
        "title"       varchar(200)    NOT NULL,
        "description" text            NOT NULL DEFAULT '',
        "status"      "task_status"   NOT NULL DEFAULT 'todo',
        "priority"    "task_priority" NOT NULL DEFAULT 'medium',
        "due_date"    date,
        "creator_id"  uuid            NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
        "assignee_id" uuid            REFERENCES "users"("id") ON DELETE SET NULL,
        "created_at"  timestamptz     NOT NULL DEFAULT now(),
        "updated_at"  timestamptz     NOT NULL DEFAULT now(),
        CONSTRAINT "chk_tasks_title_not_blank" CHECK (length(trim("title")) > 0)
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "idx_tasks_creator_created" ON "tasks" ("creator_id", "created_at" DESC)`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_tasks_assignee_created" ON "tasks" ("assignee_id", "created_at" DESC)`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_tasks_created_at" ON "tasks" ("created_at" DESC)`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_tasks_status" ON "tasks" ("status")`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_tasks_priority" ON "tasks" ("priority")`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_tasks_due_date" ON "tasks" ("due_date")`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_tasks_title_trgm" ON "tasks" USING gin ("title" gin_trgm_ops)`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_tasks_description_trgm" ON "tasks" USING gin ("description" gin_trgm_ops)`,
    );

    await queryRunner.query(`
      CREATE TABLE "comments" (
        "id"         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
        "task_id"    uuid        NOT NULL REFERENCES "tasks"("id") ON DELETE CASCADE,
        "author_id"  uuid        NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
        "body"       text        NOT NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "chk_comments_body_length" CHECK (char_length("body") BETWEEN 1 AND 5000)
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "idx_comments_task_created" ON "comments" ("task_id", "created_at")`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_comments_author" ON "comments" ("author_id")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "comments"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "tasks"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "users"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "task_priority"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "task_status"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "user_role"`);
  }
}
