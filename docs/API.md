# API reference

Base URL: `http://localhost:4000/api` (the web app reaches it as `/api` through
the Next.js proxy).

- **Interactive docs (Swagger UI):** <http://localhost:4000/api/docs>
- **OpenAPI 3 spec:** <http://localhost:4000/api/docs-json>, also committed as
  [`openapi.json`](openapi.json) for reading without running the API

## Conventions

**Authentication.** `POST /auth/login` and `POST /auth/register` set an
`access_token` cookie (httpOnly, `SameSite=Lax`, `Secure` when
`COOKIE_SECURE=true`) and also return the token in the body. Any endpoint
accepts either the cookie or `Authorization: Bearer <token>`. Tokens are
HS256 JWTs that expire after `JWT_EXPIRES_IN` (default 1 day).

**Roles.** `admin`, `manager`, `member`. Registration always creates a
`member`; an admin can change roles. Role changes apply on the next request,
because the user is re-read on every request rather than trusted from the token.

**Errors.** Standard NestJS shape:

```json
{ "statusCode": 400, "message": ["dueDate must be YYYY-MM-DD"], "error": "Bad Request" }
```

| Status | Meaning |
| ------ | ------- |
| 400 | Validation failed, unknown fields sent, or an illegal workflow move |
| 401 | Missing, invalid or expired token; wrong credentials |
| 403 | Signed in, but the role or ownership does not allow it |
| 404 | Does not exist, **or** exists but is not visible to the caller |
| 409 | Email already registered |
| 429 | Rate limit exceeded |

Unknown body properties are rejected (`forbidNonWhitelisted`), so a client
cannot slip in fields such as `role` or `userId`.

**Pagination.** List endpoints take `page` (from 1) and `limit` (1–100) and return:

```json
{ "data": [ ... ], "meta": { "page": 1, "limit": 20, "total": 42, "totalPages": 3 } }
```

**Rate limits** (per client IP, per minute): 300 by default, 10 for login,
5 for registration, 120 batches for event collection.

---

## Auth

| Method | Path             | Auth   | Description |
| ------ | ---------------- | ------ | ----------- |
| POST   | `/auth/register` | public | `{ email, name, password }` → `{ user, accessToken }`; password needs 8+ characters with a letter and a number |
| POST   | `/auth/login`    | public | `{ email, password }` → `{ user, accessToken }` |
| POST   | `/auth/logout`   | public | Clears the cookie (204) |
| GET    | `/auth/me`       | any    | The current user |

## Users

| Method | Path               | Auth  | Description |
| ------ | ------------------ | ----- | ----------- |
| GET    | `/users`           | any   | Paginated; `q` matches name or email, `role` filters. Used for the assignee picker |
| PATCH  | `/users/:id/role`  | admin | `{ role }`. Admins cannot demote themselves |

## Tasks

Access rules:

| Action                              | Member                       | Manager / Admin |
| ----------------------------------- | ---------------------------- | --------------- |
| See, comment                        | tasks they created or are assigned to | all tasks |
| Change status                       | creator or assignee          | all tasks       |
| Edit fields, reassign               | creator                      | all tasks       |
| Delete                              | creator                      | all tasks       |
| Approve (`in_review → done`)        | creator only                 | all tasks       |

Workflow: `todo → in_progress → in_review → done`, plus `in_progress → todo`,
`in_review → in_progress` (changes requested) and `done → in_progress` (reopen).
Other moves return 400.

| Method | Path              | Description |
| ------ | ----------------- | ----------- |
| GET    | `/tasks`          | List visible tasks (query parameters below) |
| GET    | `/tasks/summary`  | `{ total, byStatus: { todo, in_progress, in_review, done }, overdue }` |
| GET    | `/tasks/:id`      | One task |
| POST   | `/tasks`          | `{ title, description?, priority?, dueDate?, assigneeId?, status? }` (status: `todo` or `in_progress`) |
| PATCH  | `/tasks/:id`      | Any of the fields above, and/or `status` |
| DELETE | `/tasks/:id`      | 204; comments are deleted with it |

`GET /tasks` query parameters:

| Parameter    | Example                         | Notes |
| ------------ | ------------------------------- | ----- |
| `q`          | `onboarding`                    | Case-insensitive substring of title or description |
| `status`     | `todo,in_progress`              | One or more |
| `priority`   | `high,urgent`                   | One or more |
| `assigneeId` | `<uuid>` · `me` · `unassigned`  | |
| `creatorId`  | `<uuid>` · `me`                 | |
| `dueFrom`, `dueTo` | `2026-12-01`              | Inclusive date range |
| `sortBy`     | `createdAt` (default), `updatedAt`, `dueDate`, `priority`, `status`, `title` | Tasks without a due date always sort last |
| `sortOrder`  | `desc` (default) · `asc`        | |
| `page`, `limit` | `1`, `20`                    | |

A task in responses:

```json
{
  "id": "0b6c…",
  "title": "Write onboarding docs",
  "description": "Cover local setup and the release process",
  "status": "in_review",
  "priority": "high",
  "dueDate": "2026-12-31",
  "creator": { "id": "…", "name": "Alice Member", "email": "alice@taskflow.dev" },
  "assignee": { "id": "…", "name": "Bob Member", "email": "bob@taskflow.dev" },
  "commentCount": 2,
  "permissions": { "canEdit": true, "canDelete": true, "allowedStatuses": ["in_progress", "done"] },
  "createdAt": "2026-12-14T09:44:18.444Z",
  "updatedAt": "2026-12-14T10:02:51.003Z"
}
```

`permissions` is computed for the caller, so clients render only the actions
that will succeed instead of duplicating the rules.

## Comments

| Method | Path                       | Description |
| ------ | -------------------------- | ----------- |
| GET    | `/tasks/:taskId/comments`  | Paginated, oldest first; each has `canEdit` / `canDelete` |
| POST   | `/tasks/:taskId/comments`  | `{ body }` (1–5000 characters) |
| PATCH  | `/comments/:id`            | `{ body }`; author only |
| DELETE | `/comments/:id`            | Author, manager or admin |

## Events

| Method | Path            | Auth   | Description |
| ------ | --------------- | ------ | ----------- |
| POST   | `/events`       | public | Collect a batch (202) |
| GET    | `/events`       | admin  | Raw events, newest first. Filters: `name`, `userId`, `sessionId`, `anonymousId`, `from`, `to` (ISO date-times) |
| GET    | `/events/stats` | admin  | `from`/`to` (default: last 7 days) → `{ total, uniqueSessions, uniqueUsers, byName, byDay, topPages }` |

```http
POST /api/events
Content-Type: application/json

{
  "events": [
    {
      "eventId": "6f1c2a4e-1b7d-4c55-9d1e-2f3c0e9b8a71",
      "name": "task_status_changed",
      "occurredAt": "2026-12-14T10:00:00.000Z",
      "anonymousId": "7ee43d18-f9a8-4e1a-9ace-16c8179ad0b9",
      "sessionId": "2426e3e8-6b04-4d72-bf0f-8d5b2b7c199e",
      "path": "/tasks/0b6c…",
      "properties": { "taskId": "0b6c…", "from": "in_progress", "to": "in_review" }
    }
  ]
}
```

→ `202 { "accepted": 1, "duplicates": 0 }`

- 1–50 events per batch; `name` is snake_case; `properties` at most 4 KB of JSON.
- `eventId` is unique: re-sending it is counted as a duplicate, not stored twice.
- `userId` is **not** accepted from the client: it comes from the session
  cookie or token, if any. User agent and receive time are added by the server.
- `occurredAt` more than 5 minutes in the future (bad client clock) is pinned
  to the receive time.

## Health

`GET /health` (public) → `{ "status": "ok", "postgres": "up", "mongo": "up" }`,
or 503 when a database is unreachable.

## Try it with curl

```bash
API=http://localhost:4000/api
TOKEN=$(curl -s -X POST $API/auth/login -H 'content-type: application/json' \
  -d '{"email":"alice@taskflow.dev","password":"Password123!"}' | jq -r .accessToken)

curl -s "$API/tasks?q=docs&status=todo,in_progress&sortBy=dueDate&sortOrder=asc" \
  -H "Authorization: Bearer $TOKEN" | jq '.meta, .data[].title'
```
