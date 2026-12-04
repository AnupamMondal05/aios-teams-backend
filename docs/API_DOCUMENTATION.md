# API documentation

Base URL: `/api/v1`. All responses use `{ "success": boolean, "message": string, "data": object }`; errors use `{ "success": false, "message": string, "errors": [] }`. Invalid request bodies return `422`, unauthenticated requests `401`, inaccessible resources `404`, and authentication throttling `429`.

All serialized dates are ISO 8601 UTC; meeting duration is in minutes. Paginated endpoints expose `data.items` and `data.meta` (`page`, `limit`, `total`, `totalPages`); older response keys remain as aliases where applicable. Validation errors contain `{ field, message }` entries. Cross-team access returns `404` to avoid exposing resource existence; insufficient role on an accessible resource returns `403`. Team-scoped team/project/task/meeting responses include a `permissions.role` hint where available.

The default server port is `5000`; CORS defaults to `http://localhost:5173` and allows credentials. See [FRONTEND_CONTRACT.md](./FRONTEND_CONTRACT.md) for the frontend's complete endpoint, role, and response contract.

## Health

- `GET /health` — executes `SELECT 1`; returns `200` with `data.database = "connected"` only if PostgreSQL is reachable. Database failures return a sanitized `500`.

## Authentication

- `POST /auth/register` — body: `{ "email", "password", "name" }`; password must be 12–72 UTF-8 bytes. Creates a user with a bcrypt password hash and a session. Returns `201`, an access token, and a public user object.
- `POST /auth/login` — body: `{ "email", "password" }`; returns `200` with a new access token and public user. Invalid credentials use the same `401` response.
- `POST /auth/refresh` — reads the refresh token from the `refreshToken` HttpOnly cookie; rotates it and returns a new access token. Reuse of a previously consumed token revokes the associated session and all its refresh tokens.
- `POST /auth/logout` — revokes the session associated with the refresh cookie and clears it. Safe to call without a cookie.
- `GET /auth/me` — authenticated; returns the current public user.

Access tokens are short-lived JWTs returned in response data and should be sent as `Authorization: Bearer <token>`. Refresh tokens are random opaque values stored only as SHA-256 hashes in PostgreSQL and are never returned in JSON.

Refresh cookies use `HttpOnly`, `SameSite=lax` by default, and `/api/v1/auth` path scoping. `COOKIE_SECURE=true` enables `Secure`; it is always enabled in production. For a cross-site frontend, configure `REFRESH_COOKIE_SAME_SITE=none` and serve over HTTPS so the cookie is also `Secure`. Browser clients must send requests with credentials enabled. Configure `CORS_ORIGIN` as a comma-separated origin allowlist; the default frontend origin is `http://localhost:5173`.

- `POST /auth/forgot-password` — body `{ "email" }`; always returns the same generic `200` response whether or not an account exists. Existing accounts receive a single-use token hashed in PostgreSQL, expiring after one hour. Delivery uses the configured email service.
- `POST /auth/reset-password` — body `{ "token", "newPassword" }`; consumes a valid, unexpired token, updates the bcrypt password hash, and revokes all of the user's sessions and refresh tokens. Reused/expired tokens return `400`.

## Users

All user routes require a valid Bearer access token.

- `GET /users/me` — current public profile.
- `PATCH /users/me` — accepts only `name` and/or `avatarUrl`; other fields (including team/role fields) are rejected.
- `GET /users/me/preferences`, `PATCH /users/me/preferences` — read/replace `{ "emailOnAssignment", "emailOnDeadline", "emailOnMeetingSummary", "emailOnInvitation" }`, all boolean fields required on update.

Preference keys absent from older JSON rows are returned as `false`.
- `PATCH /users/change-password` — body: `{ "currentPassword", "newPassword" }`; changes the hash and revokes all sessions, requiring sign-in again.
- `GET /users/:id` — returns the public profile only to the same user or someone sharing a team; otherwise returns `404`.
- `GET /users/me/teams` — current memberships and team summaries (up to 100).
- `GET /users/me/tasks` — tasks assigned to the current user only (up to 100).

## Teams, invitations, and projects

All endpoints below require a Bearer access token.

- `POST /teams` — body `{ "name", "description?" }`; creates the team and creator's `ADMIN` membership in one transaction.
- `GET /teams` — teams the current user belongs to.
- `GET /teams/:teamId` — member-only team details.
- `PATCH /teams/:teamId`, `DELETE /teams/:teamId` — `ADMIN` only.
- `GET /teams/:teamId/members` — members and roles; team members only.
- `POST /teams/:teamId/invitations` — `ADMIN` or `MANAGER`; body `{ "email", "role?" }`. Managers can invite `MEMBER` only; only an admin may invite another role. Invitations expire after `INVITATION_TTL_HOURS` (default 168). The token is stored hashed; an invitation URL is returned to the authorized inviter and delivered through the configured email adapter.
- `POST /teams/:teamId/invitations/accept` — invited account only; body `{ "token", "action": "accept" | "reject" }`. The signed-in account email must match the invitation address.
- `GET /invitations/me` — lists pending, unexpired invitations for the signed-in user's email.
- `POST /invitations/:invitationId/accept`, `POST /invitations/:invitationId/reject` — invitee-only ID-based responses; the authenticated email must match the invite email. The token-based acceptance endpoint remains supported for email links.
- `GET /teams/:teamId/invitations` — `ADMIN`/`MANAGER`; lists pending invitations, including role and expiry.
- `DELETE /teams/:teamId/invitations/:invitationId` — `ADMIN`/`MANAGER`; revokes a pending invitation. A `MANAGER` can revoke member-role invitations only.
- `DELETE /teams/:teamId/members/:userId` — `ADMIN` or `MANAGER`; managers can remove regular members only. The last admin cannot be removed.
- `PATCH /teams/:teamId/members/:userId/role` — body `{ "role": "ADMIN" | "MANAGER" | "MEMBER" }`; managers can change regular members to `MEMBER` or `MANAGER` but cannot grant `ADMIN`. The last admin cannot be demoted.
- `POST /teams/:teamId/projects`, `GET /teams/:teamId/projects` — project creation is `ADMIN`/`MANAGER`; listing is available to team members.
- `GET /projects/:projectId`, `PATCH /projects/:projectId`, `DELETE /projects/:projectId` — read for team members; changes/deletion are `ADMIN`/`MANAGER`.
- Project create/update accepts `description`, `status` (`ACTIVE`, `ON_HOLD`, `COMPLETED`, `ARCHIVED`), `startDate`, and `dueDate`. List/detail include `progress: { completed, total, percentComplete }`, `taskCount`, `meetingCount`, and `memberCount`. `memberCount` is the containing team's membership count because projects do not have a separate membership model. The response includes `permissions.role`.
- `GET /projects/:projectId/meetings` — up to 100 meetings in the project; team members only.
- `GET /projects/:projectId/progress` — task counts grouped by status in the database; returns completed, total, and percentage.

Non-members receive `404` for team/project resources to avoid revealing whether a cross-team ID exists. Team creation, invitation acceptance, member role changes, and last-admin checks use database transactions. A team must retain at least one `ADMIN`.

Email delivery is modular. `EMAIL_PROVIDER=console` is the default and logs only recipient, subject, and expiry (not the invitation token); the invitation URL is returned to the authorized inviter. For SMTP, set `EMAIL_PROVIDER=smtp`, `SMTP_HOST`, and `SMTP_FROM`, and optionally configure `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, and `SMTP_PASSWORD`. `APP_BASE_URL` sets the origin used to build invitation URLs.

## Tasks and Kanban

- `POST /projects/:projectId/tasks` — any project member may create a task. `teamId` and `createdById` are derived from the project and authenticated user; an optional assignee must be a member of that project team.
- `GET /projects/:projectId/tasks` — paginated project task list; team members only.
- `GET /tasks` — paginated tasks across the caller's teams; supports `teamId`, `projectId`, `assigneeId`, `status`, `priority`, `search`, `overdue`, `dueFrom`, `dueTo`, `page`, `limit`, `sortBy`, and `sortOrder`. Requested team/project filters are membership-checked and inaccessible IDs return `404`.
- `GET /tasks/:taskId`, `PATCH /tasks/:taskId`, `DELETE /tasks/:taskId` — read for team members; mutations follow the role rules below.
- `PATCH /tasks/:taskId/status` — body `{ "status": "TODO" | "IN_PROGRESS" | "COMPLETED" }`; moving a task appends it to the target column and reindexes its former column.
- `PATCH /tasks/:taskId/position` — body `{ "status": "TODO" | "IN_PROGRESS" | "COMPLETED", "position": integer }`; `status` is optional and `position` is required. Reorders/moves the task and reindexes affected status columns transactionally.
- `GET /users/me/tasks` — assigned tasks for the current user.

Task listing supports `teamId`, `projectId`, `assigneeId`, `status`, `priority`, `search`, `pending=true`, `completed=true`, `overdue=true`, `upcoming=true`, `upcomingDays` (1–90, default 7), `dueFrom`, `dueTo`, `page`, `limit` (up to 100), `sortBy` (`createdAt`, `updatedAt`, `dueDate`, `priority`, `title`, `position`), and `sortOrder`. Paginated responses include `{ "items": [], "meta": { "page", "limit", "total", "totalPages" } }`; legacy `tasks`/`pagination` keys remain for compatibility.

`ADMIN` and `MANAGER` can manage all tasks in their teams. A `MEMBER` can update, delete, change status, or reorder only tasks assigned to them or created by them. Any member may create tasks; an assignee is validated against the project's team. Assignment and invitation notifications are persisted through the notification service. Kanban status and position updates run in serializable database transactions and reindex the affected columns.

## Meetings and AI

- `POST /projects/:projectId/meetings` — creates a meeting; team and creator are derived from the project and authenticated user.
- `GET /projects/:projectId/meetings`, `GET /meetings/history` — meeting lists visible to team members.
- `GET /meetings` — membership-scoped page for meeting list views; query supports `teamId`, `projectId`, `status`, `from`, `to`, `upcoming`, `page`, and `limit`.
- `GET /meetings/:meetingId/audio-url` — team-member-only endpoint returning a short-lived signed URL; returns `404` when audio is unavailable.
- `GET /meetings/:meetingId` — meeting details and a short-lived signed audio URL, when audio exists.
- `PATCH /meetings/:meetingId` — creator, admin, or manager may update details or cancel by setting `status: "CANCELLED"`.
- `DELETE /meetings/:meetingId` — creator, admin, or manager.
- `POST /meetings/:meetingId/participants` — creator/admin/manager; body `{ "userIds": ["UUID"] }`; every participant must be in the project team. The creator is added automatically at meeting creation.
- `DELETE /meetings/:meetingId/participants/:userId` — creator/admin/manager.
- `POST /meetings/:meetingId/audio` — multipart form field `audio`; creator/admin/manager only. Accepted types are MP3, WAV, M4A, WebM, and OGG, with matching MIME type, extension, and file signature. Maximum size is `AUDIO_MAX_SIZE_MB` (default 50 MB). Files are stored privately in Supabase Storage; the database keeps metadata and an object URL, while API reads provide expiring signed URLs.
- `POST /meetings/:meetingId/transcripts`, `GET /meetings/:meetingId/transcripts` — submit and list versioned transcript text; newest version is marked `isLatest`.

Transcript submission requires the meeting creator or a team `ADMIN`/`MANAGER`; other meeting members may read transcript history but cannot append versions. This prevents a regular member from replacing the source text used by AI processing.

Meeting team members may call `POST /meetings/:meetingId/ai/transcribe`, `POST /meetings/:meetingId/ai/summarize`, and `POST /meetings/:meetingId/ai/extract-actions`, or read `GET /meetings/:meetingId/ai/status`, `GET /meetings/:meetingId/summary`, and `GET /meetings/:meetingId/action-items`. Meeting AI operations use mock adapters by default (`AI_MODE=mock`). Provider response data is Zod-validated before it is saved; concurrent work is protected by a processing status lock and completed results are keyed by audio path/transcript version.

Only team admins/managers may `POST /action-items/:actionItemId/approve`, `/reject`, or `/convert-to-task`. Conversion requires prior approval, validates the suggested assignee against team membership, and transactionally links one created task to the action item; retries cannot create a second task. The live AI HTTP endpoint and payload shapes are **PROPOSED and require confirmation from Person 3 and Person 4**; see [AI_INTEGRATION.md](./AI_INTEGRATION.md).

- `GET /action-items` — membership-scoped, paginated list; optional `teamId`, `projectId`, `meetingId`, and `status` filters. Responses include nullable `confidence` when supplied by the AI provider.
- `PATCH /action-items/:actionItemId` — `ADMIN`/`MANAGER` only, and only while status is `PENDING`; accepts `title`, `description`, `assigneeId`, `deadline`, `priority`, and `category`. Non-null assignees must belong to the meeting's team.
- `GET /summaries` — recent summaries across accessible teams; accepts `teamId`, `page` (default 1), and `limit` (default 20, max 100).
- `GET /search?q=&teamId=` — authenticated grouped search over tasks, projects, meetings, and team members. `q` must be 2–100 characters; each group is capped at five results and is scoped to memberships.

AI endpoint request/response details:

| Endpoint | Access | Request | Success response |
|---|---|---|---|
| `POST /meetings/:meetingId/ai/transcribe` | Authenticated meeting member; audio must already be stored | Empty JSON body | `200`, `{ "transcript": { "id", "meetingId", "version", "content", "language", ... } }` |
| `POST /meetings/:meetingId/ai/summarize` | Authenticated meeting member; latest transcript required | Empty JSON body | `200`, `{ "summary": { "id", "meetingId", "version", "content", "keyPoints", ... } }` |
| `POST /meetings/:meetingId/ai/extract-actions` | Authenticated meeting member; latest transcript required | Empty JSON body | `200`, `{ "actionItems": [...] }`; new items start `PENDING` |
| `GET /meetings/:meetingId/ai/status` | Authenticated meeting member | None | `200`, `{ "status": { "processingStatus", "latestTranscript", "latestSummary", "actionItemCount" } }` |
| `GET /meetings/:meetingId/summary` | Authenticated meeting member | None | `200`, `{ "summary": { ... } }`; `404` until generated |
| `GET /meetings/:meetingId/action-items` | Authenticated meeting member | None | `200`, `{ "actionItems": [...] }` |
| `POST /action-items/:actionItemId/approve` | Team `ADMIN`/`MANAGER` | Empty JSON body | `200`, `{ "actionItem": { ... } }`; only `PENDING` items can be approved |
| `POST /action-items/:actionItemId/reject` | Team `ADMIN`/`MANAGER` | Empty JSON body | `200`, `{ "actionItem": { ... } }`; only `PENDING` items can be rejected |
| `POST /action-items/:actionItemId/convert-to-task` | Team `ADMIN`/`MANAGER` | Empty JSON body | `201`, `{ "task": { ... } }`; requires `APPROVED`, valid team assignee, and returns `409` if already converted |

These endpoints return `401` without authentication, `404` for inaccessible meeting/action-item IDs, `403` for insufficient action-item role, `409` for concurrent/invalid state transitions, and `502` for invalid provider responses. They use the common error envelope.

## Dashboard

All dashboard endpoints require a Bearer access token. Data is limited to teams the caller belongs to. Optional shared query parameters are `teamId` (UUID), `projectId` (UUID), `from`, and `to` (ISO-8601 datetimes; `from` cannot be later than `to`). Inaccessible team/project filters return `404`.

- `GET /dashboard/overview` — task counts (`total`, `completed`, `pending`, `inProgress`, `overdue`), upcoming deadline count/list, recent meetings, audit activities, recent summaries, project completion percentages, previous-period `trends`, and `weeklyTaskActivity` (`weeks` 1–52, default 8).
- `GET /dashboard/tasks` — task page ordered by due date then creation date; accepts `page` (default 1) and `limit` (default 20, maximum 100). Returns `{ "tasks": [], "pagination": { "page", "limit", "total", "totalPages" } }`.
- `GET /dashboard/team-productivity` — aggregated completed/pending/in-progress/total counts and completion/contribution percentages by team and member, including zero-task teams and members.
- `GET /dashboard/upcoming-deadlines` — upcoming non-completed tasks due within the next seven days; accepts `limit` (default 20, maximum 100).
- `GET /dashboard/recent-activities` — audit log rows scoped to accessible teams; accepts `limit` (default 20, maximum 100) and the shared date/project filters.

Counts and completion percentages use Prisma `count`/`groupBy`; task tables are not loaded wholesale to compute statistics. Weekly created/completed counts use parameterized PostgreSQL date-series aggregation. Comparison windows use task `createdAt` for created counts and current `COMPLETED` status plus `updatedAt` for completion counts; this is not historical status-change analytics. Project completion is `completed / total * 100`; an empty project returns zero percent. All dashboard endpoints accept `teamId`, `projectId`, `from`, and `to`.

## Notifications

All notification routes require a Bearer access token and operate only on the authenticated user's notifications. List response data provides the canonical `{ "items": [], "meta": { "page", "limit", "total", "totalPages" } }` and keeps the previous `notifications`/`pagination` aliases.

- `GET /notifications` — paginated inbox; query `page` (default 1), `limit` (default 20, max 100), and `unreadOnly` (boolean, default false).
- `GET /notifications/unread-count` — returns `{ "count": number }`.
- `PATCH /notifications/:notificationId/read` — marks one owned notification read; no request body; returns `{ "notification": { "id", "isRead", "updatedAt" } }`.
- `PATCH /notifications/read-all` — marks all the caller's unread notifications read; no request body; returns `{ "updatedCount": number }`.
- `DELETE /notifications/:notificationId` — deletes one owned notification; no request body. A foreign or missing notification returns `404`.

Task assignments, team invitations, and completed meeting summaries create notifications. The configurable deadline job sends `DEADLINE_REMINDER` and `TASK_OVERDUE` notifications to assignees. It is controlled by `NOTIFICATION_JOB_ENABLED`, `NOTIFICATION_JOB_INTERVAL_MS`, and `DEADLINE_REMINDER_HOURS`; a unique database `dedupeKey` prevents repeated alerts for the same task/event/deadline. `EMAIL_PROVIDER` remains optional and does not affect the REST inbox.

## Activity and security

Dashboard activity uses the `AuditLog` table. Team and project creation, task create/update/delete/status/reorder, project update/delete, meeting create/update/delete/participant changes, and transcript submissions are recorded with actor and team scope. These audit writes participate in the corresponding database transaction. Records are returned only for the caller's teams; team deletion removes its audit history.

The shared response error envelope is `{ "success": false, "message": "...", "errors": [] }`. Validation errors return `422`, authentication errors `401`, forbidden role checks `403`, unavailable/out-of-scope resources `404`, conflicts `409`, throttling `429`, and sanitized server failures `500`. Production responses never include stack traces or raw database messages.

## Test database

Set `TEST_DATABASE_URL` and `TEST_DIRECT_URL` in the ignored `.env.test` file. Tests override `DATABASE_URL` with the test URL and refuse an exact match to the regular application URL. Apply migrations to the test database by setting `DATABASE_URL` and `DIRECT_URL` to those test values and running `npx prisma migrate deploy`, then run `npm run test:integration`. If no test URL is configured, DB integration tests are skipped and the default test target is the local `aios_test` database.
