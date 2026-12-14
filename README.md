# TaskFlow

A task management platform with authentication, role-based access, a review
workflow for tasks, comments, and website event tracking.

Built by **Dimas Mulya** ([@dimasmuly](https://github.com/dimasmuly)).

| Layer     | Technology                                                        |
| --------- | ----------------------------------------------------------------- |
| Frontend  | Next.js 16 (App Router), React 19, TanStack Query, Tailwind CSS 4 |
| Backend   | NestJS 12, TypeORM, Mongoose, class-validator, Swagger            |
| Databases | PostgreSQL 16 (users, tasks, comments) · MongoDB 7 (events)       |
| Tests     | Vitest, Supertest, React Testing Library                          |

More documentation:

- **[docs/API.md](docs/API.md)**: endpoint reference (also served live at `/api/docs`)
- **[docs/DESIGN.md](docs/DESIGN.md)**: design decisions, trade-offs, and how to verify event tracking

---

## Setup and run

### 1. Install the prerequisites

| Tool | Version | Check with |
| --- | --- | --- |
| [Node.js](https://nodejs.org/) | 24 or newer | `node -v` |
| npm | 11 or newer (ships with Node 24) | `npm -v` |
| [Docker Desktop](https://www.docker.com/products/docker-desktop/) (or Docker Engine + Compose) | any recent | `docker compose version` |
| Git | any | `git --version` |

Docker only runs the two databases. You do not need PostgreSQL or MongoDB
installed on your machine.

### 2. Clone the repository

```bash
git clone https://github.com/dimasmuly/Taskflow.git
cd Taskflow
```

### 3. Install dependencies

```bash
npm run setup
```

This installs the backend and frontend packages and creates `backend/.env`
from [`backend/.env.example`](backend/.env.example). The defaults work for
local development as they are. The settings you may want to change:

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `4000` | API port |
| `DATABASE_URL` | `postgres://taskflow:taskflow@localhost:5432/taskflow` | PostgreSQL connection |
| `MONGODB_URI` | `mongodb://localhost:27017/taskflow` | MongoDB connection |
| `JWT_SECRET` | a placeholder | Signing key for sessions. **Use a long random value outside local development** (at least 32 characters, e.g. `openssl rand -hex 32`) |
| `JWT_EXPIRES_IN` | `1d` | Session length |
| `CORS_ORIGIN` | `http://localhost:3000` | Origins allowed to call the API directly |
| `COOKIE_SECURE` | `false` | Set to `true` when serving over HTTPS |

The API checks these at start-up and refuses to boot if one is missing or
invalid. The frontend needs no configuration locally; its optional settings are
in [`frontend/.env.example`](frontend/.env.example) (copy it to
`frontend/.env.local` to change them).

### 4. Start the databases

Make sure Docker Desktop is running, then:

```bash
npm run db:up
```

This starts PostgreSQL on port 5432 and MongoDB on port 27017 and waits until
both are healthy. `docker compose ps` should show both as `healthy`.

### 5. Create the schema and load demo data

```bash
npm run seed
```

This applies the database migrations and fills both databases with demo data:
5 users, 40 tasks, about 55 comments and about 300 tracked events from the last
7 days. You can run it again at any time to reset the demo data.

### 6. Start the API

In a terminal:

```bash
npm run dev:api
```

Wait for `Nest application successfully started`, then check:

- <http://localhost:4000/api/health> returns `{"status":"ok","postgres":"up","mongo":"up"}`
- <http://localhost:4000/api/docs> opens the interactive API documentation

### 7. Start the web app

In a second terminal:

```bash
npm run dev:web
```

Open <http://localhost:3000> and sign in with one of the demo accounts. The
password for all of them is `Password123!`, and the login page has shortcuts
that fill them in.

| Email | Role | What to try |
| --- | --- | --- |
| `admin@taskflow.dev` | admin | All tasks, **Events** analytics, **Users** role management |
| `manager@taskflow.dev` | manager | All tasks; can edit, approve and delete any of them |
| `alice@taskflow.dev` | member | Only tasks she created or is assigned to |
| `bob@taskflow.dev` | member | The same, from another member's point of view |
| `carol@taskflow.dev` | member | |

You can also create your own account from **Create one** on the login page.
New accounts are members; sign in as the admin to promote them.

### 8. Stop everything

Press `Ctrl+C` in both terminals, then:

```bash
npm run db:down     # stops the databases; the data is kept
npm run db:reset    # or: delete all data and start with empty databases
```

### Running without the root scripts

The root [`package.json`](package.json) scripts are shortcuts. The equivalent
commands are:

```bash
docker compose up -d --wait

cd backend
npm ci
cp .env.example .env
npm run seed            # migrations + demo data
npm run start:dev       # API on :4000

cd ../frontend          # in another terminal
npm ci
npm run dev             # web app on :3000
```

### Production build

```bash
# API
cd backend
npm run build
npm run start:prod                 # reads backend/.env; applies pending migrations on start

# Web app (API_URL is where /api/* is forwarded; set it for both commands)
cd frontend
API_URL=http://localhost:4000 npm run build
API_URL=http://localhost:4000 npm run start    # serves on :3000
```

---

## How the pieces fit together

```
Browser ──► Next.js :3000 ──/api/* forwarded──► NestJS :4000 ──► PostgreSQL  users, tasks, comments
                                                             └──► MongoDB     website events
```

The browser only talks to the Next.js server. Requests to `/api/*` are
forwarded to the NestJS API, so the login cookie stays on one site and no CORS
setup is needed in the browser.

## Databases

| Database | Holds | Schema | Demo data |
| --- | --- | --- | --- |
| PostgreSQL | users, tasks, comments | [migration](backend/src/database/migrations/1765700000000-InitialSchema.ts) | [seed.ts](backend/src/database/seeds/seed.ts) |
| MongoDB | website events | [Mongoose schema](backend/src/events/schemas/tracked-event.schema.ts) with indexes and a 180-day TTL | same script |

```bash
npm run migrate                              # apply pending migrations only
npm --prefix backend run migration:revert    # roll back the last migration
npm run seed                                 # reset both databases to the demo data
```

The seed is deterministic, so it always produces the same data. It truncates
existing data and refuses to run with `NODE_ENV=production`.

To look at the data directly:

```bash
docker compose exec postgres psql -U taskflow -c 'select status, count(*) from tasks group by 1'
docker compose exec mongo mongosh taskflow --eval 'db.events.find().sort({receivedAt:-1}).limit(5)'
```

## Tests

```bash
npm test            # backend unit tests + frontend tests (no database needed)
npm run test:e2e    # backend end-to-end tests (needs the databases from step 4)
npm run lint
npm run typecheck
```

| Suite | Location | Covers |
| --- | --- | --- |
| Backend unit (18 tests) | `backend/src/**/*.spec.ts` | Workflow transitions, task access rules, the roles guard, password hashing and login errors |
| Backend e2e (22 tests) | `backend/test/app.e2e-spec.ts` | The real HTTP API on real databases: cookies, member scoping, search/filter/sort/pagination, workflow approval, comment permissions, role changes, event ingestion and de-duplication, admin-only analytics |
| Frontend (26 tests) | `frontend/src/**/*.test.{ts,tsx}` | Event tracker (batching, retries, sessions), form validation, URL filters, workflow buttons, task form |

The e2e tests use separate `taskflow_test` databases, so they never touch the
demo data. The PostgreSQL test database is created automatically the first
time the container starts. If your Docker volume is older than that, create it
once with:

```bash
docker compose exec postgres createdb -U taskflow taskflow_test
```

## Verifying event tracking

1. Sign in as `admin@taskflow.dev`, open the user menu (top right) and turn on
   **Event debugger**. Adding `?debug_tracking=1` to any URL also works.
2. Use the app. Every event appears in the debugger with its delivery status:
   `queued`, then `sending`, then `sent`.
3. Click **Verify with server**. The debugger reads this tab's events back from
   MongoDB and marks each one `✓ stored` or `✗ missing`.
4. Open **Events** in the top navigation for totals, events per day, top pages
   and the raw event stream (live refresh, filters by type or session; **This tab**
   shows only your own session).

The full list of tracked events and how delivery works is in
[docs/DESIGN.md](docs/DESIGN.md#event-tracking).

## Troubleshooting

| Problem | Fix |
| --- | --- |
| `Cannot connect to the Docker daemon` | Start Docker Desktop, then run `npm run db:up` again |
| Port 5432 or 27017 already in use | Another database is running locally. Stop it, or start these on other ports: `POSTGRES_PORT=5433 MONGO_PORT=27018 npm run db:up`, and update `DATABASE_URL` / `MONGODB_URI` in `backend/.env` |
| Port 3000 or 4000 already in use | Web: `npm --prefix frontend run dev -- -p 3001`. API: change `PORT` in `backend/.env` and start the web app with `API_URL=http://localhost:<port>` |
| `Invalid environment configuration` when the API starts | A value in `backend/.env` is missing or wrong; the message names it. Compare with `backend/.env.example` |
| `/api/health` shows a database as `down` | The containers stopped (for example after a restart). Run `npm run db:up`; the API reconnects by itself |
| Signed in but sent back to the login page | The session expired or the API was restarted with a different `JWT_SECRET`. Sign in again |

## Project structure

```
.
├── docker-compose.yml          PostgreSQL + MongoDB for development
├── database/postgres/init/     creates the e2e test database
├── docs/                       API reference, OpenAPI spec, design notes
├── backend/                    NestJS API
│   ├── src/
│   │   ├── auth/               register, login, logout, current user
│   │   ├── users/              user entity, roles, role changes
│   │   ├── tasks/              entity, workflow, access rules, list queries
│   │   ├── comments/
│   │   ├── events/             event collection and analytics (MongoDB)
│   │   ├── common/             guards, decorators, pagination, rate limiting
│   │   ├── database/           connection, migrations, seed
│   │   └── health/
│   └── test/                   end-to-end tests
└── frontend/                   Next.js app
    └── src/
        ├── app/                pages: login/register, tasks, admin
        ├── components/         UI components, tasks, admin, event debugger
        ├── hooks/              data fetching, URL-based filters
        ├── lib/tracking/       event tracker
        └── proxy.ts            sends signed-out visitors to the login page
```

## Scope

The time-boxed choices and what I would do next are listed in
[docs/DESIGN.md](docs/DESIGN.md#trade-offs-and-what-i-would-do-next). The
optional PHP/Laravel and Vue/Angular items were not attempted; the time went
into tests, security and event-tracking verification instead.

## License

[Apache License 2.0](LICENSE)
