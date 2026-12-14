# Design notes

Key decisions, the trade-offs behind them, and how to check that event
tracking works.

## Architecture

```
 Browser ──► Next.js (3000) ──/api/* rewrite──► NestJS (4000) ──► PostgreSQL  users, tasks, comments
   │            proxy.ts: redirect                │  guards: rate limit → JWT → roles
   │            signed-out visitors               └──────────────► MongoDB     events
   └─ tracker: batches events ──► POST /api/events
```

- **One origin for the browser.** Next.js rewrites `/api/*` to the API, so the
  session cookie is first-party, there is no CORS preflight in normal use, and
  `sendBeacon` works for analytics. CORS is still configured for direct API
  clients.
- **Client-rendered app pages, server-rendered shell.** Task data is
  per-user and changes often, so pages fetch with TanStack Query (caching,
  background refresh, keeping the previous page visible while paginating)
  rather than rendering on the server. `proxy.ts` (Next 16's renamed
  middleware) redirects signed-out visitors before any protected page renders.

## Which database holds what

| Data | Store | Why |
| --- | --- | --- |
| Users, tasks, comments | **PostgreSQL** | Relational by nature (task → creator/assignee, comment → task/author), needs integrity (foreign keys, cascades, unique emails, check constraints) and flexible filtering, sorting and counting. |
| Website events | **MongoDB** | Append-only, high volume, free-form `properties` that differ per event type, read in aggregate. No joins needed. A TTL index ages raw data out automatically. Keeping this write-heavy traffic off Postgres protects the transactional workload. |

Events reference users by id only. Nothing joins across the two stores at
query time; the admin UI shows short ids.

## Data model

### PostgreSQL ([migration](../backend/src/database/migrations/1765700000000-InitialSchema.ts))

```
users     id uuid PK · email UNIQUE (lower-case enforced by CHECK) · name · password_hash · role user_role · timestamps
tasks     id uuid PK · title (CHECK not blank) · description · status task_status · priority task_priority
          · due_date date · creator_id FK→users ON DELETE CASCADE · assignee_id FK→users ON DELETE SET NULL · timestamps
comments  id uuid PK · task_id FK→tasks ON DELETE CASCADE · author_id FK→users ON DELETE CASCADE
          · body (CHECK 1–5000 chars) · timestamps
```

- **Postgres enums** for role, status and priority: invalid values cannot be
  stored, and `priority` sorts in its declared order (low < medium < high < urgent)
  without a lookup table.
- **`due_date` is a `date`**, not a timestamp: a due date is a calendar day,
  and this avoids time-zone shifts. The frontend formats it without converting.
- **Indexes follow the queries the API makes:**

  | Index | Serves |
  | --- | --- |
  | `(creator_id, created_at DESC)`, `(assignee_id, created_at DESC)` | A member's default view: "my tasks, newest first" |
  | `(created_at DESC)` | Managers/admins listing everything |
  | `status`, `priority`, `due_date` | Filters and the due-date sort |
  | GIN `pg_trgm` on `title` and `description` | `ILIKE '%term%'` search; a B-tree cannot use a leading wildcard |
  | `comments (task_id, created_at)` | A task's comment thread in order, and comment counts |

- **Schema changes are migrations** (`synchronize` is off). The API applies
  pending migrations on start (`DB_RUN_MIGRATIONS`), and they can be run or
  reverted by hand.

### MongoDB ([schema](../backend/src/events/schemas/tracked-event.schema.ts))

```
events { eventId (unique), name, userId|null, anonymousId, sessionId, path, referrer,
         properties {…}, userAgent, occurredAt, receivedAt }
```

Indexes: unique `eventId` (idempotent ingestion), `occurredAt`, `(name, occurredAt)`,
`(userId, occurredAt)`, `(sessionId, occurredAt)`, and a TTL index on
`receivedAt` that deletes raw events after 180 days.

## Security

- **Session in an httpOnly cookie**, so JavaScript (and XSS) cannot read the
  token. `SameSite=Lax` plus JSON-only endpoints is the CSRF defence: a
  cross-site form cannot send `application/json`, and Lax cookies are not
  sent on cross-site `fetch`. `Secure` is turned on with `COOKIE_SECURE=true`.
  The token is also returned in the body for API clients (Swagger, curl).
- **The user is re-read on every request** (one indexed primary-key lookup),
  so a role change or deleted account takes effect immediately instead of when
  the JWT expires.
- **Deny by default.** Authentication is a global guard; routes opt out with
  `@Public()`. Roles are checked by a second global guard (`@Roles()`).
  Ownership rules live in one module ([`task-access.ts`](../backend/src/tasks/task-access.ts))
  used by the service, by the `permissions` sent to the UI, and by the tests.
- **Hidden tasks return 404, not 403**, so members cannot probe which task ids exist.
- **Passwords:** bcrypt (cost 12). A failed login takes the same time and
  returns the same message whether or not the email exists.
- **Input:** DTO validation with whitelisting and `forbidNonWhitelisted`
  (clients cannot set `role`, `creatorId` or an event's `userId`), parameterised
  queries only, LIKE wildcards escaped, sort columns from an allowlist, 256 KB
  body limit, 4 KB per event's properties.
- **Rate limiting** per IP, tighter on login (10/min) and registration (5/min).
- `helmet` headers, environment validated at boot (for example, `JWT_SECRET`
  must be at least 32 characters), open-redirect guard on `?next=` after login.

## Task workflow

`todo → in_progress → in_review → done`, with ways back (request changes,
reopen). Approval (`in_review → done`) is reserved for the task's creator or a
manager/admin, so an assignee cannot sign off their own work. The API returns
`permissions.allowedStatuses` for the caller; the UI renders exactly those as
buttons ("Start work", "Send to review", "Approve & complete", …) instead of a
free status dropdown.

## Performance

- List queries use only many-to-one joins (creator, assignee), so
  `OFFSET/LIMIT` cannot split a row, and select only the user columns shown.
- Comment counts for a page of tasks come from **one grouped query**, not one per task.
- Status-tab counts come from one `GROUP BY` with a `FILTER` clause for overdue tasks.
- Event stats are **one aggregation** (`$facet`) over an indexed time range.
- The tracker batches events (10 per request or every 2 s), so a burst of
  clicks is one request.
- Frontend: TanStack Query caches responses, keeps the previous page on screen
  while the next loads, and search is debounced (350 ms).

## Event tracking

### What is tracked

| Event | When | Properties |
| --- | --- | --- |
| `page_view` | Every route change | (path is on every event) |
| `sign_up`, `login`, `logout` | Auth actions | `method` |
| `login_failed` | Wrong credentials | `reason` (never the email) |
| `task_viewed` | Task page opened | `taskId`, `status` |
| `task_created` | After the API confirms | `taskId`, `priority`, `status`, `hasAssignee`, `hasDueDate` |
| `task_updated` | Fields edited | `taskId`, `fields` (names only, not values) |
| `task_status_changed` | Workflow move | `taskId`, `from`, `to` |
| `task_deleted` | | `taskId`, `status` |
| `comment_added`, `comment_deleted` | | `taskId`, `length` |
| `search_performed` | Once per distinct query, after results arrive | `query`, `results` |
| `filter_changed`, `sort_changed` | | `filter`, `value` |
| `user_role_changed` | Admin changes a role | `targetUserId`, `role` |

Action events are sent **after the API confirms the action**, so the event
stream does not count attempts that failed.

### How events are delivered ([tracker.ts](../frontend/src/lib/tracking/tracker.ts))

1. `track()` stamps each event with a UUID, the time, the path, a persistent
   `anonymousId` (localStorage) and a `sessionId` (sessionStorage, renewed after
   30 idle minutes), then queues it.
2. The queue is sent when it reaches 10 events or after 2 seconds.
3. Network and 5xx failures are retried with exponential backoff, resending the
   **same event ids**; the API's unique index turns a retry of an event it
   already stored into a counted duplicate. Events the API rejects (4xx) are
   dropped rather than retried forever.
4. When the tab is hidden or closed, the remaining queue goes out with
   `navigator.sendBeacon`, which survives page unload.
5. The server adds what the client should not be trusted with: `userId` (from
   the session), `userAgent`, `receivedAt`; and pins future timestamps from
   skewed clocks.

### Verifying event tracking

There are four ways to check it, from quickest to most thorough.

**1. On-screen debugger (any user).** Turn it on from the user menu
(**Event debugger**) or with `?debug_tracking=1` on any URL
(`NEXT_PUBLIC_TRACKING_DEBUG=true` turns it on for everyone). A pill in the
corner counts events; expanded, it lists every event this page tracked, with
its delivery status (`queued`, `sending`, `sent`, `failed`, `dropped`), the
number of attempts, and the full payload on click. Stop the API and you can
watch events fail and retry, then deliver once it is back.

**2. Round-trip check (admin).** In the debugger, **Verify with server**
sends anything still queued, reads this tab's session back from MongoDB
(`GET /api/events?sessionId=…`) and marks each event `✓ stored` or
`✗ missing`, ending with a summary such as "All 13 events tracked on this
page are stored in MongoDB". This compares what the browser sent with what
was stored, event by event.

**3. Admin dashboard: Events page.** Totals, unique sessions and users, events
per day, top pages, counts by type, and the raw stream with live refresh
(every 5 s). Filter by type, click a session id, or press **This tab** to see
only your own session while you click around in another window.

**4. Database and automated tests.**

```bash
docker compose exec mongo mongosh taskflow --eval '
  db.events.find({}, {name:1, path:1, properties:1, receivedAt:1}).sort({receivedAt:-1}).limit(10)'
docker compose exec mongo mongosh taskflow --eval '
  db.events.aggregate([{$group:{_id:"$name", n:{$sum:1}}}, {$sort:{n:-1}}])'
```

`backend/test/app.e2e-spec.ts` checks ingestion, deduplication of retried
events, that the user id comes from the session and cannot be forged, payload
validation, admin-only access and the aggregate numbers.
`frontend/src/lib/tracking/tracker.test.ts` checks batching, retries with the
same ids, backoff, dropping invalid events, the beacon flush and session renewal.

## Testing strategy

Tests focus where a bug would hurt most:

- **Access control and workflow** in both layers: pure unit tests of the rules,
  plus e2e tests proving the HTTP API enforces them (members cannot see, edit,
  approve or delete what they should not).
- **The full HTTP stack against real databases** (e2e), because query
  behaviour (search escaping, `NULLS LAST`, enum ordering, cascades, unique
  indexes) is exactly what mocks would hide.
- **Tracker delivery logic**, where silent data loss is the risk.
- **Forms and workflow UI**: what users see and what gets sent.

Besides the automated suites, the main flows were exercised in a real browser
(Chrome, desktop and mobile widths): sign in, search, filter, create, move
through the workflow, comment, edit, delete, role-restricted pages, and the
tracking round-trip check.

## Trade-offs and what I would do next

| Choice | Why | Next step at scale |
| --- | --- | --- |
| Offset pagination | Simple, supports "page N of M" | Keyset (cursor) pagination for very large lists |
| One access token, 1-day expiry, no refresh token | Less moving parts; user re-read per request covers role changes and deletions | Short-lived access token + rotating refresh token, server-side revocation list |
| CSRF via `SameSite=Lax` + JSON only | Adequate for a same-site app | Double-submit CSRF token if cookies must work cross-site |
| Events written directly to MongoDB | Enough for this volume; batching keeps request counts low | Put a queue (Kafka, Redis Streams) between ingestion and storage; pre-aggregate daily stats |
| Unique counts via `$addToSet` in the stats query | Exact and simple | Approximate counting (HyperLogLog) or rollup collections for long ranges |
| No caching layer | Queries are indexed and fast at this size | Cache `/events/stats` briefly (e.g. Redis, 30 s); ETags on task lists |
| IP addresses are not stored with events | Privacy by default | Store a truncated IP or a country if needed |
| Browser flows checked by hand, not committed | Time | Add Playwright tests to CI |
| No Dockerfiles for the apps | Compose runs the databases; apps run with npm | Multi-stage images and a full-stack Compose profile |
| No real-time updates | Lists refresh after every change made in the app | WebSocket or SSE for task changes and the live event feed |
| Optional PHP/Laravel and Vue/Angular items | Not attempted; time went to tests, security and tracking verification | |
