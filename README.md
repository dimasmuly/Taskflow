# TaskFlow

A task management platform with authentication, role-based access, a review
workflow for tasks, comments, and website event tracking.

| Layer      | Technology                                                        |
| ---------- | ----------------------------------------------------------------- |
| Frontend   | Next.js 16 (App Router), React 19, TanStack Query, Tailwind CSS 4 |
| Backend    | NestJS 12, TypeORM, Mongoose, class-validator, Swagger            |
| Databases  | PostgreSQL 16 (users, tasks, comments) · MongoDB 7 (events)       |
| Tests      | Vitest, Supertest, React Testing Library                          |

- **[docs/API.md](docs/API.md)**: endpoint reference (also live at `/api/docs`)
- **[docs/DESIGN.md](docs/DESIGN.md)**: design decisions, trade-offs, and how to verify event tracking

---

## Quick start

Prerequisites: **Node.js 24**, **npm 11**, **Docker** (with Compose).

```bash
npm run setup      # install backend + frontend dependencies, create backend/.env
npm run db:up      # start PostgreSQL and MongoDB in Docker
npm run seed       # apply migrations and load demo data into both databases
```

Then, in two terminals:

```bash
npm run dev:api    # NestJS on http://localhost:4000 (Swagger: /api/docs)
npm run dev:web    # Next.js on http://localhost:3000
```

Open <http://localhost:3000> and sign in with a demo account
(password for all of them: `Password123!`):

| Email                  | Role    | What it shows                                       |
| ---------------------- | ------- | --------------------------------------------------- |
| `admin@taskflow.dev`   | admin   | All tasks, event analytics, user role management    |
| `manager@taskflow.dev` | manager | All tasks; can edit, approve and delete any of them |
| `alice@taskflow.dev`   | member  | Only tasks she created or is assigned to            |
| `bob@taskflow.dev`     | member  | Same, from another member's point of view           |
| `carol@taskflow.dev`   | member  |                                                     |

The login page has shortcuts that fill these in.

### Without the root scripts

```bash
docker compose up -d --wait

cd backend
npm ci
cp .env.example .env
npm run migration:run     # optional: the API also applies migrations on start
npm run seed
npm run start:dev

cd ../frontend
npm ci
npm run dev
```

### Ports and configuration

| Service    | Default port | Change it with                                     |
| ---------- | ------------ | -------------------------------------------------- |
| Next.js    | 3000         | `npm run dev -- -p 3001`                           |
| NestJS API | 4000         | `PORT` in `backend/.env` (and `API_URL` for Next)  |
| PostgreSQL | 5432         | `POSTGRES_PORT=5433 docker compose up -d` + `DATABASE_URL` |
| MongoDB    | 27017        | `MONGO_PORT=27018 docker compose up -d` + `MONGODB_URI`    |

All backend settings are listed in [`backend/.env.example`](backend/.env.example)
and validated at start-up: the API refuses to boot with a missing or weak
`JWT_SECRET`, for example. The frontend's settings are in
[`frontend/.env.example`](frontend/.env.example); the defaults work locally.

---

## Databases

| Database   | Holds                    | Schema                                                                                     | Seed                                            |
| ---------- | ------------------------ | ------------------------------------------------------------------------------------------ | ----------------------------------------------- |
| PostgreSQL | users, tasks, comments   | [migration](backend/src/database/migrations/1765700000000-InitialSchema.ts) (TypeORM, hand-written SQL) | [seed.ts](backend/src/database/seeds/seed.ts) |
| MongoDB    | website events           | [Mongoose schema](backend/src/events/schemas/tracked-event.schema.ts) with indexes + TTL    | same script                                     |

```bash
npm --prefix backend run migration:run      # apply pending migrations
npm --prefix backend run migration:revert   # roll back the last one
npm run seed                                # reset BOTH databases to the demo data
npm run db:reset                            # drop the Docker volumes and start empty
```

The seed is deterministic (seeded random generator): it creates 5 users,
40 tasks spread across statuses, priorities and due dates, ~55 comments and
~300 events over the last 7 days. It truncates existing data and refuses to
run with `NODE_ENV=production`.

Inspect the data directly:

```bash
docker compose exec postgres psql -U taskflow -c 'select status, count(*) from tasks group by 1'
docker compose exec mongo mongosh taskflow --eval 'db.events.find().sort({receivedAt:-1}).limit(5)'
```

---

## Tests

```bash
npm test            # backend unit tests + frontend tests (no database needed)
npm run test:e2e    # backend end-to-end tests against real PostgreSQL + MongoDB
```

| Suite                   | Location                                    | Covers                                                                                                   |
| ----------------------- | ------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Backend unit (18)       | `backend/src/**/*.spec.ts`                  | Workflow transitions, task access matrix, `RolesGuard`, `AuthService` (hashing, uniform login errors)    |
| Backend e2e (22)        | `backend/test/app.e2e-spec.ts`              | The real HTTP stack: cookies, member scoping, search/filter/sort/pagination, workflow approval, comment permissions, role changes, event ingestion, idempotency, admin-only analytics |
| Frontend (26)           | `frontend/src/**/*.test.{ts,tsx}`           | Event tracker (batching, retries, backoff, dropping invalid events, beacon, sessions), form validation, open-redirect guard, URL filters, workflow buttons, task form |

The e2e suite uses a separate `taskflow_test` database (created by
`database/postgres/init` when the Postgres container is first created) and a
`taskflow_test` Mongo database, so it never touches demo data. Point it
elsewhere with `E2E_DATABASE_URL` / `E2E_MONGODB_URI`.

> If your Postgres volume existed before the init script was added, create the
> test database once:
> `docker compose exec postgres createdb -U taskflow taskflow_test`

Other checks: `npm run lint` and `npm run typecheck`.

---

## Verifying event tracking

Short version (details in [docs/DESIGN.md](docs/DESIGN.md#verifying-event-tracking)):

1. Sign in as `admin@taskflow.dev`, open the user menu and turn on **Event debugger**
   (or add `?debug_tracking=1` to any URL).
2. Use the app: every event appears in the debugger with its delivery status
   (`queued → sending → sent`).
3. Click **Verify with server**: the debugger reads this tab's session back from
   MongoDB and marks each event `✓ stored` or `✗ missing`.
4. **Events** in the top navigation shows totals, events per day, top pages and
   the raw event stream (live refresh, filter by type or session; **This tab**
   filters to your own session).

---

## Project structure

```
.
├── docker-compose.yml          PostgreSQL + MongoDB for development
├── database/postgres/init/     creates the e2e test database
├── docs/                       API reference, OpenAPI spec, design notes
├── backend/                    NestJS API
│   ├── src/
│   │   ├── auth/               register/login/logout/me, JWT cookie
│   │   ├── users/              user entity, roles, admin role changes
│   │   ├── tasks/              entity, workflow, access rules, list queries
│   │   ├── comments/
│   │   ├── events/             MongoDB event ingestion and analytics
│   │   ├── common/             guards, decorators, pagination, rate limiting
│   │   ├── database/           data source, migrations, seed
│   │   └── health/
│   └── test/                   e2e suite
└── frontend/                   Next.js app
    └── src/
        ├── app/                routes: (auth) login/register, (app) tasks, admin
        ├── components/         UI kit, tasks, admin, tracking debugger
        ├── hooks/              data fetching (TanStack Query), URL filters
        ├── lib/tracking/       event tracker
        └── proxy.ts            redirects signed-out visitors
```

## Not included

Time-boxed choices are explained in [docs/DESIGN.md](docs/DESIGN.md#trade-offs-and-what-i-would-do-next).
The optional items (PHP/Laravel, Vue/Angular) were not attempted; the time went
into tests, security and the tracking verification flow instead.
