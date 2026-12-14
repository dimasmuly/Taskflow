import 'reflect-metadata';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { BCRYPT_ROUNDS } from '../../auth/auth.constants.js';
import { Comment } from '../../comments/comment.entity.js';
import {
  TrackedEvent,
  TrackedEventSchema,
} from '../../events/schemas/tracked-event.schema.js';
import { Task } from '../../tasks/task.entity.js';
import { TaskStatus } from '../../tasks/task.enums.js';
import { User } from '../../users/user.entity.js';
import { createDataSource } from '../data-source.js';
import {
  COMMENTS,
  DESCRIPTIONS,
  EVENT_PATHS,
  PRIORITIES,
  SEED_PASSWORD,
  SEED_USERS,
  STATUSES,
  TASK_TITLES,
} from './seed-data.js';

/**
 * Resets both databases to a known demo state. Deterministic (seeded PRNG),
 * so the same command always produces the same data.
 *
 *   npm run seed
 */
if (process.env.NODE_ENV === 'production') {
  console.error('Refusing to seed: NODE_ENV=production');
  process.exit(1);
}

// mulberry32: tiny deterministic PRNG.
let state = 20261214;
const rand = () => {
  state |= 0;
  state = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = <T>(list: readonly T[]): T =>
  list[Math.floor(rand() * list.length)];
const DAY = 24 * 60 * 60 * 1000;
const isoDate = (d: Date) => d.toISOString().slice(0, 10);

async function seedPostgres() {
  const dataSource = createDataSource();
  await dataSource.initialize();
  await dataSource.runMigrations({ transaction: 'each' });

  try {
    await dataSource.transaction(async (em) => {
      await em.query(
        'TRUNCATE TABLE "comments", "tasks", "users" RESTART IDENTITY CASCADE',
      );

      const passwordHash = await bcrypt.hash(SEED_PASSWORD, BCRYPT_ROUNDS);
      const users = await em.save(
        User,
        SEED_USERS.map((u) => em.create(User, { ...u, passwordHash })),
      );
      const members = users.filter((u) => u.role === 'member');

      const now = Date.now();
      const tasks = await em.save(
        Task,
        TASK_TITLES.map((title, i) => {
          // Members create most tasks so each has some of their own to manage.
          const creator = i % 4 === 0 ? pick(users.slice(0, 2)) : pick(members);
          const assignee = rand() < 0.15 ? null : pick(users);
          const createdAt = new Date(now - Math.floor(rand() * 30) * DAY);
          const due =
            rand() < 0.2
              ? null
              : new Date(now + Math.floor(rand() * 40 - 10) * DAY);
          return em.create(Task, {
            title,
            description: pick(DESCRIPTIONS),
            status: pick(STATUSES),
            priority: pick(PRIORITIES),
            dueDate: due ? isoDate(due) : null,
            creatorId: creator.id,
            assigneeId: assignee?.id ?? null,
            createdAt,
            updatedAt: createdAt,
          });
        }),
      );

      const comments: Comment[] = [];
      for (const task of tasks) {
        const count = Math.floor(rand() * 4);
        for (let c = 0; c < count; c++) {
          const author = pick(
            users.filter(
              (u) =>
                u.id === task.creatorId ||
                u.id === task.assigneeId ||
                u.role !== 'member',
            ),
          );
          const createdAt = new Date(
            task.createdAt.getTime() + (c + 1) * 3 * 60 * 60 * 1000,
          );
          comments.push(
            em.create(Comment, {
              taskId: task.id,
              authorId: author.id,
              body: pick(COMMENTS),
              createdAt,
              updatedAt: createdAt,
            }),
          );
        }
      }
      await em.save(Comment, comments);

      const done = tasks.filter((t) => t.status === TaskStatus.DONE).length;
      console.log(
        `Postgres: ${users.length} users, ${tasks.length} tasks (${done} done), ${comments.length} comments`,
      );
    });
    return await dataSource.getRepository(User).find();
  } finally {
    await dataSource.destroy();
  }
}

async function seedMongo(users: User[]) {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is not set');
  await mongoose.connect(uri);
  try {
    const Events = mongoose.model(TrackedEvent.name, TrackedEventSchema);
    await Events.deleteMany({});
    await Events.syncIndexes();

    const now = Date.now();
    const events: TrackedEvent[] = [];
    for (let s = 0; s < 60; s++) {
      const user = rand() < 0.8 ? pick(users) : null;
      const sessionId = randomUUID();
      const anonymousId = `anon-${Math.floor(rand() * 40)}`;
      let at = now - Math.floor(rand() * 7 * DAY);
      const steps = 2 + Math.floor(rand() * 8);
      for (let i = 0; i < steps; i++) {
        at += Math.floor(rand() * 90_000);
        const path = i === 0 ? '/tasks' : pick(EVENT_PATHS);
        const name =
          i === 0
            ? 'page_view'
            : pick([
                'page_view',
                'page_view',
                'task_viewed',
                'task_created',
                'task_status_changed',
                'comment_added',
                'search_performed',
                'filter_changed',
              ]);
        events.push({
          eventId: randomUUID(),
          name,
          userId: user?.id ?? null,
          anonymousId,
          sessionId,
          path,
          referrer: null,
          properties:
            name === 'search_performed'
              ? { query: pick(['bug', 'docs', 'api', 'design']) }
              : {},
          userAgent: 'seed-script',
          occurredAt: new Date(Math.min(at, now)),
          receivedAt: new Date(Math.min(at, now)),
        });
      }
    }
    await Events.insertMany(events);
    console.log(`MongoDB: ${events.length} events across 60 sessions`);
  } finally {
    await mongoose.disconnect();
  }
}

const users = await seedPostgres();
await seedMongo(users);
console.log(`\nSign in with any of these (password: ${SEED_PASSWORD}):`);
for (const u of SEED_USERS) console.log(`  ${u.role.padEnd(8)} ${u.email}`);
