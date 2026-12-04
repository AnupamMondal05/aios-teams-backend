# Frontend API contract

Source of truth for the React client. Base URL is `http://localhost:5000/api/v1` in development. All routes below are relative to `/api/v1`.

## Global conventions

- Protected routes require `Authorization: Bearer <accessToken>`, except `POST /auth/refresh`, which uses the `refreshToken` HttpOnly cookie.
- Browser clients must send credentials on refresh requests (`fetch` `credentials: 'include'` or Axios `withCredentials: true`). CORS credentials are enabled; configure `CORS_ORIGIN` to the exact frontend origin. Local defaults: port `5000`, origin `http://localhost:5173`, cookie `SameSite=lax` and not `Secure`. For cross-site HTTPS deployments configure `REFRESH_COOKIE_SAME_SITE=none`; the API then sets `Secure`.
- Success envelopes are `{ "success": true, "message": "...", "data": { ... } }`. Errors are `{ "success": false, "message": "...", "errors": [{ "field": "...", "message": "..." }] }`; non-validation errors can return an empty `errors` array.
- Paginated endpoints return `data.items` and `data.meta = { page, limit, total, totalPages }`. Some older endpoints keep compatibility aliases such as `tasks`/`pagination` or `notifications`/`pagination`.
- Request and response dates are ISO 8601 UTC strings. Meeting `duration` is integer minutes. Project `memberCount` is the count of members in the containing team (there is no separate project-membership table).
- A resource outside the authenticated user's team scope returns `404`, the same as a missing resource. A known resource with an insufficient role returns `403`. Do not infer access from client-supplied IDs or roles.
- Validation failures are `422`; malformed requests are `400`; unauthenticated is `401`; forbidden role is `403`; missing/out-of-scope is `404`; duplicate/state conflicts are `409`; throttling is `429`; unexpected failures are sanitized `500`.

## Role permission matrix

| Operation | ADMIN | MANAGER | MEMBER |
|---|---:|---:|---:|
| Read team, members, projects, meetings, tasks, dashboard and search data | Yes | Yes | Yes |
| Update/delete team; change member roles; invite/revoke invitations | Yes | Invitation management only; may invite/revoke member invitations and manage regular members | No |
| Create project; update/delete project | Yes | Yes | No |
| Create task | Yes | Yes | Yes |
| Edit/delete/reorder task | Any task in team | Any task in team | Task assigned to or created by member |
| Create/edit/delete meeting metadata and participants | Yes | Yes | Meeting creator only |
| Edit/approve/reject/convert action items | Yes | Yes | No |

Managers cannot grant ADMIN, invite non-MEMBER roles, or manage an ADMIN. A team must retain at least one ADMIN.

## Endpoint contracts

### Health and authentication

| Method and path | Auth / role | Query and body | Success `data` example | Errors |
|---|---|---|---|---|
| `GET /health` | Public | None | `{ "database": "connected" }` | `500` if DB is unavailable |
| `POST /auth/register` | Public; rate-limited | `{ email, password, name }` | `{ user, accessToken }`; refresh cookie set | `422`, `409`, `429` |
| `POST /auth/login` | Public; rate-limited | `{ email, password }` | `{ user, accessToken }`; refresh cookie set | `401`, `422`, `429` |
| `POST /auth/forgot-password` | Public; rate-limited | `{ email }` | Generic message, same for known/unknown emails | `422`, `429` |
| `POST /auth/reset-password` | Public; rate-limited | `{ token, newPassword }` | `{}`; all user sessions revoked | `400` for invalid/expired/used token, `422`, `429` |
| `POST /auth/refresh` | Refresh cookie; rate-limited | No body; browser credentials required | `{ user, accessToken }`; rotated cookie set | `401`, `429` |
| `POST /auth/logout` | Refresh cookie optional | No body | `{}`; cookie cleared | `500` |
| `GET /auth/me` | User | None | `{ user }` | `401` |
| `PATCH /users/change-password` | User | `{ currentPassword, newPassword }` | `{}`; refresh cookie cleared and sessions revoked | `400`, `401`, `422` |

Password reset tokens are random, single-use, expire after one hour, and are stored only as SHA-256 hashes. The console email adapter is the default; SMTP is optional.

### User profile and preferences

| Method and path | Auth / role | Query and body | Success `data` example | Errors |
|---|---|---|---|---|
| `GET /users/me` | User | None | `{ user: { id, email, name, avatarUrl, createdAt, updatedAt } }` | `401`, `404` |
| `PATCH /users/me` | User | `{ name? , avatarUrl? }`; avatar URL may be `null` | `{ user }` | `422` |
| `GET /users/me/preferences` | User | None | `{ preferences: { emailOnAssignment, emailOnDeadline, emailOnMeetingSummary, emailOnInvitation } }` | `401`, `404` |
| `PATCH /users/me/preferences` | User | Same four boolean fields, all required | `{ preferences }` | `422` |
| `GET /users/:id` | User; same user or shared team | UUID path | `{ user }` | `401`, `404` |
| `GET /users/me/teams` | User | None | `{ teams: [{ id, name, role, joinedAt, ... }] }` | `401` |
| `GET /users/me/tasks` | User | None | `{ tasks: [...] }`; only tasks assigned to caller | `401` |

Avatar upload is intentionally not added: `PATCH /users/me` accepts a validated nullable `avatarUrl`. The frontend should upload through its approved asset flow and persist the resulting URL here. Missing preference keys in legacy rows are returned as `false`.

### Teams and invitations

| Method and path | Auth / role | Query and body | Success `data` example | Errors |
|---|---|---|---|---|
| `POST /teams` | User | `{ name, description? }` | `{ team }` | `401`, `409`, `422` |
| `GET /teams` | User | None | `{ teams: [{ ..., role, joinedAt }] }` | `401` |
| `GET /teams/:teamId` | Team member | UUID path | `{ team, permissions: { role } }` | `401`, `404` |
| `PATCH /teams/:teamId` | ADMIN | `{ name? , description? }` | `{ team }` | `401`, `403`, `404`, `422` |
| `DELETE /teams/:teamId` | ADMIN | UUID path | `{}` | `401`, `403`, `404` |
| `GET /teams/:teamId/members` | Team member | UUID path | `{ members: [{ id, name, email, role, joinedAt }] }` | `401`, `404` |
| `POST /teams/:teamId/invitations` | ADMIN or MANAGER | `{ email, role? }`; MANAGER may choose only MEMBER | `{ invitation }` | `401`, `403`, `404`, `409`, `422` |
| `GET /invitations/me` | User whose email is invited | None | `{ invitations: [...] }` | `401` |
| `GET /teams/:teamId/invitations` | ADMIN or MANAGER | UUID path | `{ invitations, permissions: { role } }` | `401`, `403`, `404` |
| `DELETE /teams/:teamId/invitations/:invitationId` | ADMIN or MANAGER | UUID paths | `{}` | `401`, `403`, `404` |
| `POST /teams/:teamId/invitations/accept` | Invited user | `{ token, action: "accept" \| "reject" }` | `{}` | `401`, `404`, `409`, `422` |
| `POST /invitations/:invitationId/accept` | Invited user; email must match | UUID path; no body | `{}` | `401`, `404`, `409` |
| `POST /invitations/:invitationId/reject` | Invited user; email must match | UUID path; no body | `{}` | `401`, `404`, `409` |
| `DELETE /teams/:teamId/members/:userId` | ADMIN or MANAGER; MANAGER may remove MEMBER only | UUID paths | `{}` | `401`, `403`, `404`, `409` |
| `PATCH /teams/:teamId/members/:userId/role` | ADMIN or MANAGER | `{ role: "ADMIN" \| "MANAGER" \| "MEMBER" }` | `{ membership: { userId, role } }` | `401`, `403`, `404`, `409`, `422` |

The existing token-based accept endpoint remains available for email links. Invitation IDs never grant access by themselves; the authenticated email must equal the invitation email.

### Projects

| Method and path | Auth / role | Query and body | Success `data` example | Errors |
|---|---|---|---|---|
| `GET /teams/:teamId/projects` | Team member | UUID path | `{ projects: [{ ..., taskCount, meetingCount, memberCount, progress: { completed, total, percentComplete } }], permissions: { role } }` | `401`, `404` |
| `POST /teams/:teamId/projects` | ADMIN or MANAGER | `{ name, description?, status?, startDate?, dueDate? }` | `{ project, permissions: { role } }` | `401`, `403`, `404`, `409`, `422` |
| `GET /projects/:projectId` | Project team member | UUID path | `{ project: { ..., taskCount, meetingCount, memberCount, progress }, permissions: { role } }` | `401`, `404` |
| `PATCH /projects/:projectId` | ADMIN or MANAGER | Any non-empty subset of project fields above | `{ project, permissions: { role } }` | `401`, `403`, `404`, `409`, `422` |
| `DELETE /projects/:projectId` | ADMIN or MANAGER | UUID path | `{}` | `401`, `403`, `404` |
| `GET /projects/:projectId/progress` | Project team member | UUID path | `{ progress: { completed, total, percentComplete } }` | `401`, `404` |

Project status is `ACTIVE`, `ON_HOLD`, `COMPLETED`, or `ARCHIVED`. Project metrics are aggregated in the database; no per-project member relation exists, so `memberCount` is the team's member count.

### Tasks

| Method and path | Auth / role | Query and body | Success `data` example | Errors |
|---|---|---|---|---|
| `POST /projects/:projectId/tasks` | Project team member | `{ title, description?, assigneeId?, priority?, dueDate?, category? }` | `{ task, permissions: { role } }` | `401`, `404`, `422` |
| `GET /projects/:projectId/tasks` | Project team member | `page`, `limit`, `assigneeId`, `status`, `priority`, `search`, `overdue`, `dueFrom`, `dueTo`, `sortBy`, `sortOrder` | `{ items, meta, tasks, pagination, permissions: { role } }` | `401`, `404`, `422` |
| `GET /tasks` | User; teams scoped to memberships | `teamId`, `projectId`, `assigneeId`, `status`, `priority`, `search`, `overdue`, `dueFrom`, `dueTo`, `page`, `limit`, `sortBy`, `sortOrder`; legacy `pending`, `completed`, `upcoming`, `upcomingDays` also supported | `{ items, meta, tasks, pagination }` | `401`, `404` for inaccessible team/project, `422` |
| `GET /tasks/:taskId` | Task team member | UUID path | `{ task, permissions: { role } }` | `401`, `404` |
| `PATCH /tasks/:taskId` | ADMIN/MANAGER or task assignee/creator | Non-empty subset of task create fields | `{ task, permissions: { role } }` | `401`, `403`, `404`, `422` |
| `DELETE /tasks/:taskId` | ADMIN/MANAGER or task assignee/creator | UUID path | `{}` | `401`, `403`, `404` |
| `PATCH /tasks/:taskId/status` | ADMIN/MANAGER or task assignee/creator | `{ status: "TODO" \| "IN_PROGRESS" \| "COMPLETED" }` | `{ task, permissions: { role } }` | `401`, `403`, `404`, `422` |
| `PATCH /tasks/:taskId/position` | ADMIN/MANAGER or task assignee/creator | `{ status?: "TODO" \| "IN_PROGRESS" \| "COMPLETED", position: integer }` | `{ task, permissions: { role } }` | `401`, `403`, `404`, `422` |

Position changes run in a database transaction and reindex the old and target status columns. Do not send `teamId`, `projectId`, `createdById`, or role as writable task fields.

### Meetings, transcripts, summaries, and AI

| Method and path | Auth / role | Query and body | Success `data` example | Errors |
|---|---|---|---|---|
| `POST /projects/:projectId/meetings` | Project team member | `{ title, description?, scheduledAt, duration, status? }` | `{ meeting, permissions: { role } }` | `401`, `404`, `422` |
| `GET /projects/:projectId/meetings` | Project team member | None; up to 100 | `{ meetings: [...], permissions: { role } }` | `401`, `404` |
| `GET /meetings` | User; teams scoped to memberships | `teamId`, `projectId`, `status`, `from`, `to`, `upcoming`, `page`, `limit` | `{ items: [{ ..., permissions: { role } }], meta, meetings, pagination }` | `401`, `404` for inaccessible filters, `422` |
| `GET /meetings/history` | User | None; caller's teams only | `{ meetings: [...] }` | `401` |
| `GET /meetings/:meetingId` | Meeting team member | UUID path | `{ meeting, permissions: { role } }` | `401`, `404` |
| `GET /meetings/:meetingId/audio-url` | Meeting team member | UUID path | `{ url, permissions: { role } }` (short-lived signed URL) | `401`, `404` |
| `PATCH /meetings/:meetingId` | Creator, ADMIN, or MANAGER | Non-empty subset of meeting title/description/schedule/duration/status | `{ meeting }` | `401`, `403`, `404`, `422` |
| `DELETE /meetings/:meetingId` | Creator, ADMIN, or MANAGER | UUID path | `{}` | `401`, `403`, `404` |
| `POST /meetings/:meetingId/participants` | Creator, ADMIN, or MANAGER | `{ userIds: [UUID, ...] }` | `{ participants: [...] }` | `401`, `403`, `404`, `422` |
| `DELETE /meetings/:meetingId/participants/:userId` | Creator, ADMIN, or MANAGER | UUID paths | `{}` | `401`, `403`, `404` |
| `POST /meetings/:meetingId/audio` | Creator, ADMIN, or MANAGER | Multipart `audio` file | `{ meeting }` | `400`, `401`, `403`, `404`, `413`, `415` |
| `POST /meetings/:meetingId/transcripts` | Creator, ADMIN, or MANAGER | `{ content, language? }` | `{ transcript }` | `401`, `403`, `404`, `409`, `422` |
| `GET /meetings/:meetingId/transcripts` | Meeting team member | UUID path | `{ transcripts: [...] }` | `401`, `404` |
| `POST /meetings/:meetingId/ai/transcribe` | Meeting team member | No body | `{ transcript }` | `401`, `404`, `409`, `502` |
| `POST /meetings/:meetingId/ai/summarize` | Meeting team member | No body | `{ summary }` | `401`, `404`, `409`, `502` |
| `POST /meetings/:meetingId/ai/extract-actions` | Meeting team member | No body | `{ actionItems: [...] }` | `401`, `404`, `409`, `502` |
| `GET /meetings/:meetingId/ai/status` | Meeting team member | UUID path | `{ status }` | `401`, `404` |
| `GET /meetings/:meetingId/summary` | Meeting team member | UUID path | `{ summary }` | `401`, `404` |
| `GET /meetings/:meetingId/action-items` | Meeting team member | UUID path | `{ actionItems: [...] }` | `401`, `404` |
| `GET /summaries` | User; caller's teams only | `teamId?`, `page?` (1), `limit?` (20, max 100) | `{ items, meta, pagination }` | `401`, `404`, `422` |

Meeting audio is stored in the configured private Supabase bucket. AI processing uses mock adapters unless configured otherwise. AI action-item `confidence` is nullable.

### Action items

| Method and path | Auth / role | Query and body | Success `data` example | Errors |
|---|---|---|---|---|
| `GET /action-items` | User; caller's teams only | `teamId?`, `projectId?`, `meetingId?`, `status?`, `page?`, `limit?` | `{ items: [{ ..., confidence }], meta, actionItems, pagination }` | `401`, `404`, `422` |
| `PATCH /action-items/:actionItemId` | ADMIN or MANAGER; state must be PENDING | Any subset of `{ title, description, assigneeId, deadline, priority, category }` | `{ actionItem: { ..., confidence }, permissions: { role } }` | `401`, `403`, `404`, `409`, `422` |
| `POST /action-items/:actionItemId/approve` | ADMIN or MANAGER | No body | `{ actionItem }` | `401`, `403`, `404`, `409` |
| `POST /action-items/:actionItemId/reject` | ADMIN or MANAGER | No body | `{ actionItem }` | `401`, `403`, `404`, `409` |
| `POST /action-items/:actionItemId/convert-to-task` | ADMIN or MANAGER; item must be APPROVED | No body | `{ task }` | `401`, `403`, `404`, `409` |

### Search and dashboard

| Method and path | Auth / role | Query and body | Success `data` example | Errors |
|---|---|---|---|---|
| `GET /search` | User; caller's teams only | Required `q` (2–100 chars); optional `teamId` | `{ query, results: { tasks: [], projects: [], meetings: [], members: [] } }`; max five per group | `401`, `404`, `422` |
| `GET /dashboard/overview` | User; optional team/project scope | `teamId?`, `projectId?`, `from?`, `to?`, `weeks?` (1–52, default 8) | `{ tasks, upcomingDeadlineCount, upcomingDeadlines, recentMeetings, recentActivities, recentSummaries, projectCompletion, trends, weeklyTaskActivity }` | `401`, `404`, `422` |
| `GET /dashboard/tasks` | User; optional team/project scope | `teamId?`, `projectId?`, `from?`, `to?`, `page?`, `limit?` | `{ items, meta, tasks, pagination }` | `401`, `404`, `422` |
| `GET /dashboard/team-productivity` | User; optional team/project scope | `teamId?`, `projectId?`, `from?`, `to?` | `{ teams: [...], members: [...] }`; member rows include completion and contribution percentages | `401`, `404`, `422` |
| `GET /dashboard/upcoming-deadlines` | User; optional team/project scope | `teamId?`, `projectId?`, `from?`, `to?`, `limit?` | `{ deadlines: [...] }` | `401`, `404`, `422` |
| `GET /dashboard/recent-activities` | User; optional team/project scope | `teamId?`, `projectId?`, `from?`, `to?`, `limit?` | `{ activities: [...] }` | `401`, `404`, `422` |

`trends.createdTasks` compares task `createdAt` values and `trends.completedTasks` counts tasks currently COMPLETED whose `updatedAt` falls in each period; status-history analytics are not stored. Weekly series are aggregated by PostgreSQL using parameterized SQL.

### Notifications

| Method and path | Auth / role | Query and body | Success `data` example | Errors |
|---|---|---|---|---|
| `GET /notifications` | User; owner only | `page?`, `limit?`, `unreadOnly?` | `{ items, meta, notifications, pagination }` | `401`, `422` |
| `GET /notifications/unread-count` | User | None | `{ count }` | `401` |
| `PATCH /notifications/:notificationId/read` | User; owner only | UUID path; no body | `{ notification: { id, isRead, updatedAt } }` | `401`, `404` |
| `PATCH /notifications/read-all` | User; owner only | No body | `{ updatedCount }` | `401` |
| `DELETE /notifications/:notificationId` | User; owner only | UUID path; no body | `{}` | `401`, `404` |

