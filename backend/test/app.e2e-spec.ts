import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { getModelToken } from '@nestjs/mongoose';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import type { Model } from 'mongoose';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { TrackedEvent } from '../src/events/schemas/tracked-event.schema.js';
import { Role } from '../src/users/role.enum.js';
import { UsersService } from '../src/users/users.service.js';

type TestUser = { id: string; token: string };

describe('TaskFlow API (e2e)', () => {
  let app: INestApplication<App>;
  let http: ReturnType<typeof request>;
  let admin: TestUser;
  let manager: TestUser;
  let alice: TestUser;
  let bob: TestUser;

  const as = (user: TestUser) => ({ Authorization: `Bearer ${user.token}` });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>({
      bodyParser: false,
    });
    configureApp(app as NestExpressApplication);
    await app.init();
    http = request(app.getHttpServer());

    await app
      .get(DataSource)
      .query(
        'TRUNCATE TABLE "comments", "tasks", "users" RESTART IDENTITY CASCADE',
      );
    await app
      .get<Model<TrackedEvent>>(getModelToken(TrackedEvent.name))
      .deleteMany({});

    // Users are created directly (registration is rate limited and only
    // makes members); tokens are minted the same way the API does.
    const users = app.get(UsersService);
    const jwt = app.get(JwtService);
    const passwordHash = await bcrypt.hash('Password123!', 4);
    const make = async (name: string, role: Role): Promise<TestUser> => {
      const u = await users.create({
        email: `${name}@e2e.dev`,
        name,
        passwordHash,
        role,
      });
      return { id: u.id, token: await jwt.signAsync({ sub: u.id, role }) };
    };
    admin = await make('admin', Role.ADMIN);
    manager = await make('manager', Role.MANAGER);
    alice = await make('alice', Role.MEMBER);
    bob = await make('bob', Role.MEMBER);
  });

  afterAll(async () => {
    await app?.close();
  });

  describe('auth', () => {
    it('registers a member and signs them in with an httpOnly cookie', async () => {
      const res = await http
        .post('/api/auth/register')
        .send({
          email: ' New.User@E2E.dev ',
          name: 'New User',
          password: 'Password123!',
        })
        .expect(201);

      expect(res.body.user).toMatchObject({
        email: 'new.user@e2e.dev',
        role: 'member',
      });
      expect(res.body.user).not.toHaveProperty('passwordHash');
      const cookie = String(res.headers['set-cookie']);
      expect(cookie).toMatch(/access_token=.+; .*HttpOnly/);
      expect(cookie).toMatch(/SameSite=Lax/);

      const me = await http
        .get('/api/auth/me')
        .set('Cookie', cookie.split(';')[0])
        .expect(200);
      expect(me.body.email).toBe('new.user@e2e.dev');
    });

    it('rejects duplicate emails, weak passwords and unknown fields', async () => {
      await http
        .post('/api/auth/register')
        .send({
          email: 'alice@e2e.dev',
          name: 'Alice 2',
          password: 'Password123!',
        })
        .expect(409);
      await http
        .post('/api/auth/register')
        .send({ email: 'weak@e2e.dev', name: 'Weak', password: 'short' })
        .expect(400);
      await http
        .post('/api/auth/register')
        .send({
          email: 'x@e2e.dev',
          name: 'X',
          password: 'Password123!',
          role: 'admin',
        })
        .expect(400);
    });

    it('logs in with valid credentials only', async () => {
      await http
        .post('/api/auth/login')
        .send({ email: 'alice@e2e.dev', password: 'Password123!' })
        .expect(200);
      const res = await http
        .post('/api/auth/login')
        .send({ email: 'alice@e2e.dev', password: 'wrong-password1' })
        .expect(401);
      expect(res.body.message).toBe('Invalid email or password');
    });

    it('requires authentication for protected routes', async () => {
      await http.get('/api/tasks').expect(401);
      await http
        .get('/api/tasks')
        .set('Authorization', 'Bearer not-a-token')
        .expect(401);
    });
  });

  describe('tasks', () => {
    let aliceTaskId: string;

    beforeAll(async () => {
      const create = (user: TestUser, body: object) =>
        http.post('/api/tasks').set(as(user)).send(body).expect(201);

      const res = await create(alice, {
        title: 'Write onboarding docs',
        description: 'Cover local setup and the release process',
        priority: 'high',
        dueDate: '2030-01-15',
        assigneeId: bob.id,
      });
      aliceTaskId = res.body.id;
      await create(alice, {
        title: 'Fix login bug',
        priority: 'urgent',
        dueDate: '2030-01-01',
      });
      await create(alice, { title: 'Plan offsite', priority: 'low' });
      await create(bob, { title: "Bob's private task", priority: 'medium' });
    });

    it('creates a task with the caller as creator and returns permissions', async () => {
      const res = await http
        .get(`/api/tasks/${aliceTaskId}`)
        .set(as(alice))
        .expect(200);
      expect(res.body).toMatchObject({
        title: 'Write onboarding docs',
        status: 'todo',
        creator: { id: alice.id },
        assignee: { id: bob.id },
        commentCount: 0,
        permissions: {
          canEdit: true,
          canDelete: true,
          allowedStatuses: ['in_progress'],
        },
      });
    });

    it('scopes members to tasks they created or are assigned to', async () => {
      const aliceList = await http.get('/api/tasks').set(as(alice)).expect(200);
      expect(aliceList.body.meta.total).toBe(3);

      const bobList = await http.get('/api/tasks').set(as(bob)).expect(200);
      expect(
        bobList.body.data.map((t: { title: string }) => t.title).sort(),
      ).toEqual(["Bob's private task", 'Write onboarding docs']);

      const managerList = await http
        .get('/api/tasks')
        .set(as(manager))
        .expect(200);
      expect(managerList.body.meta.total).toBe(4);
    });

    it('hides other members’ tasks as not found', async () => {
      const bobsTask = (
        await http.get('/api/tasks?creatorId=me').set(as(bob)).expect(200)
      ).body.data[0];
      await http.get(`/api/tasks/${bobsTask.id}`).set(as(alice)).expect(404);
    });

    it('paginates, searches, filters and sorts', async () => {
      const page = await http
        .get('/api/tasks?limit=2&page=2')
        .set(as(alice))
        .expect(200);
      expect(page.body.meta).toEqual({
        page: 2,
        limit: 2,
        total: 3,
        totalPages: 2,
      });
      expect(page.body.data).toHaveLength(1);

      const search = await http
        .get('/api/tasks?q=onboarding')
        .set(as(alice))
        .expect(200);
      expect(search.body.data.map((t: { title: string }) => t.title)).toEqual([
        'Write onboarding docs',
      ]);

      // Wildcards in the search term are matched literally.
      const literal = await http
        .get('/api/tasks?q=%25')
        .set(as(alice))
        .expect(200);
      expect(literal.body.meta.total).toBe(0);

      const byPriority = await http
        .get('/api/tasks?priority=urgent,high&sortBy=priority&sortOrder=desc')
        .set(as(alice))
        .expect(200);
      expect(
        byPriority.body.data.map((t: { priority: string }) => t.priority),
      ).toEqual(['urgent', 'high']);

      const byDue = await http
        .get('/api/tasks?sortBy=dueDate&sortOrder=asc')
        .set(as(alice))
        .expect(200);
      expect(
        byDue.body.data.map((t: { dueDate: string | null }) => t.dueDate),
      ).toEqual(['2030-01-01', '2030-01-15', null]);

      const assigned = await http
        .get('/api/tasks?assigneeId=me')
        .set(as(bob))
        .expect(200);
      expect(assigned.body.meta.total).toBe(1);

      await http.get('/api/tasks?sortBy=password').set(as(alice)).expect(400);
    });

    it('enforces the workflow and who may approve', async () => {
      const patch = (user: TestUser, body: object) =>
        http.patch(`/api/tasks/${aliceTaskId}`).set(as(user)).send(body);

      await patch(bob, { status: 'done' }).expect(400);
      await patch(bob, { status: 'in_progress' }).expect(200);
      const review = await patch(bob, { status: 'in_review' }).expect(200);
      expect(review.body.permissions.allowedStatuses).toEqual(['in_progress']);

      const denied = await patch(bob, { status: 'done' }).expect(400);
      expect(denied.body.message).toMatch(/Only the task creator/);

      const done = await patch(alice, { status: 'done' }).expect(200);
      expect(done.body.status).toBe('done');
    });

    it('lets assignees change status but not edit or delete', async () => {
      await http
        .patch(`/api/tasks/${aliceTaskId}`)
        .set(as(bob))
        .send({ title: 'Hijacked' })
        .expect(403);
      await http.delete(`/api/tasks/${aliceTaskId}`).set(as(bob)).expect(403);
    });

    it('validates the assignee and input fields', async () => {
      await http
        .post('/api/tasks')
        .set(as(alice))
        .send({ title: 'Ghost', assigneeId: randomUUID() })
        .expect(400);
      await http
        .post('/api/tasks')
        .set(as(alice))
        .send({ title: '   ' })
        .expect(400);
      await http
        .post('/api/tasks')
        .set(as(alice))
        .send({ title: 'Bad date', dueDate: '2030-02-30' })
        .expect(400);
    });

    it('returns per-status counts for the caller', async () => {
      const res = await http
        .get('/api/tasks/summary')
        .set(as(alice))
        .expect(200);
      expect(res.body).toMatchObject({
        total: 3,
        byStatus: { todo: 2, done: 1 },
      });
    });

    describe('comments', () => {
      it('lets anyone who can see the task comment on it', async () => {
        await http
          .post(`/api/tasks/${aliceTaskId}/comments`)
          .set(as(bob))
          .send({ body: 'Docs are ready for review' })
          .expect(201);

        const list = await http
          .get(`/api/tasks/${aliceTaskId}/comments`)
          .set(as(alice))
          .expect(200);
        expect(list.body.meta.total).toBe(1);
        expect(list.body.data[0]).toMatchObject({
          body: 'Docs are ready for review',
          author: { id: bob.id },
          canEdit: false,
          canDelete: false,
        });

        const task = await http
          .get(`/api/tasks/${aliceTaskId}`)
          .set(as(alice))
          .expect(200);
        expect(task.body.commentCount).toBe(1);
      });

      it('keeps comments private to the task’s audience', async () => {
        const bobsTask = (
          await http.get('/api/tasks?creatorId=me').set(as(bob))
        ).body.data[0];
        await http
          .post(`/api/tasks/${bobsTask.id}/comments`)
          .set(as(alice))
          .send({ body: 'sneaky' })
          .expect(404);
      });

      it('restricts editing to the author and deleting to author or moderators', async () => {
        const created = await http
          .post(`/api/tasks/${aliceTaskId}/comments`)
          .set(as(alice))
          .send({ body: 'Thanks!' })
          .expect(201);
        const id = created.body.id;

        await http
          .patch(`/api/comments/${id}`)
          .set(as(bob))
          .send({ body: 'edited' })
          .expect(403);
        await http.delete(`/api/comments/${id}`).set(as(bob)).expect(403);
        const edited = await http
          .patch(`/api/comments/${id}`)
          .set(as(alice))
          .send({ body: 'Thanks a lot!' })
          .expect(200);
        expect(edited.body.body).toBe('Thanks a lot!');
        await http.delete(`/api/comments/${id}`).set(as(manager)).expect(204);
      });
    });

    it('lets the creator delete a task, removing its comments', async () => {
      await http.delete(`/api/tasks/${aliceTaskId}`).set(as(alice)).expect(204);
      await http.get(`/api/tasks/${aliceTaskId}`).set(as(alice)).expect(404);
      await http
        .get(`/api/tasks/${aliceTaskId}/comments`)
        .set(as(alice))
        .expect(404);
    });
  });

  describe('users', () => {
    it('lets only admins change roles', async () => {
      await http
        .patch(`/api/users/${bob.id}/role`)
        .set(as(manager))
        .send({ role: 'manager' })
        .expect(403);
      const res = await http
        .patch(`/api/users/${bob.id}/role`)
        .set(as(admin))
        .send({ role: 'manager' })
        .expect(200);
      expect(res.body.role).toBe('manager');

      // Takes effect on the next request, without a new token.
      const list = await http.get('/api/tasks').set(as(bob)).expect(200);
      expect(list.body.meta.total).toBeGreaterThanOrEqual(3);

      await http
        .patch(`/api/users/${admin.id}/role`)
        .set(as(admin))
        .send({ role: 'member' })
        .expect(400);
    });
  });

  describe('events', () => {
    const event = (overrides: object = {}) => ({
      eventId: randomUUID(),
      name: 'page_view',
      occurredAt: new Date().toISOString(),
      anonymousId: 'anon-e2e',
      sessionId: 'session-e2e',
      path: '/tasks',
      ...overrides,
    });

    it('accepts anonymous batches and ignores retried events', async () => {
      const first = event();
      const res = await http
        .post('/api/events')
        .send({
          events: [
            first,
            event({ name: 'search_performed', properties: { query: 'docs' } }),
          ],
        })
        .expect(202);
      expect(res.body).toEqual({ accepted: 2, duplicates: 0 });

      const retry = await http
        .post('/api/events')
        .send({ events: [first, event()] })
        .expect(202);
      expect(retry.body).toEqual({ accepted: 1, duplicates: 1 });
    });

    it('attributes events to the signed-in user, never to a client-sent id', async () => {
      await http
        .post('/api/events')
        .send({ events: [event({ userId: admin.id })] })
        .expect(400);

      await http
        .post('/api/events')
        .set(as(alice))
        .send({
          events: [event({ name: 'task_created', sessionId: 'session-alice' })],
        })
        .expect(202);

      const res = await http
        .get('/api/events?sessionId=session-alice')
        .set(as(admin))
        .expect(200);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0]).toMatchObject({
        name: 'task_created',
        userId: alice.id,
      });
    });

    it('rejects malformed events', async () => {
      await http.post('/api/events').send({ events: [] }).expect(400);
      await http
        .post('/api/events')
        .send({ events: [event({ name: 'Bad Name!' })] })
        .expect(400);
      await http
        .post('/api/events')
        .send({ events: [event({ properties: { blob: 'x'.repeat(5000) } })] })
        .expect(400);
    });

    it('limits reviewing events to admins and aggregates them', async () => {
      await http.get('/api/events').set(as(alice)).expect(403);
      await http.get('/api/events/stats').set(as(manager)).expect(403);

      const stats = await http
        .get('/api/events/stats')
        .set(as(admin))
        .expect(200);
      expect(stats.body.total).toBe(4);
      expect(stats.body.uniqueSessions).toBe(2);
      expect(stats.body.uniqueUsers).toBe(1);
      expect(stats.body.byName).toEqual(
        expect.arrayContaining([
          { name: 'page_view', count: 2 },
          { name: 'search_performed', count: 1 },
          { name: 'task_created', count: 1 },
        ]),
      );
      expect(stats.body.topPages[0]).toEqual({ path: '/tasks', count: 2 });
    });
  });

  it('reports database health', async () => {
    const res = await http.get('/api/health').expect(200);
    expect(res.body).toEqual({ status: 'ok', postgres: 'up', mongo: 'up' });
  });
});
