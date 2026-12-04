# Database schema

PostgreSQL is the source of truth. Prisma 6.19.3 maps the models below to UUID-keyed tables. `createdAt` is set by PostgreSQL on insert; `updatedAt` is maintained by Prisma. Team-owned tasks, meetings, and action items carry a `teamId`, and composite project/meeting foreign keys prevent records from crossing team boundaries.

## Models and relationships

- **User** stores a unique email, display name, optional avatar URL, notification preference JSON, and `passwordHash` only. It is the parent for team membership, authored records, assignments, notifications, sessions, and password reset tokens. User email is lowercased by the auth service before lookup/insert. Teams/projects/meetings restrict deleting their creator; membership and user-owned records cascade where they have no independent value.
- **Team** is created by a user and owns members, invitations, projects, tasks, meetings, and action items. Team deletion cascades to its dependent workspace data.
- **TeamMember** joins a user to a team with a `TeamRole`. `(teamId, userId)` is unique, so membership cannot be duplicated. Membership is removed when its team or user is deleted.
- **TeamInvitation** belongs to a team and records the normalized invite email, role, hashed invitation token, expiry, acceptance, and revocation. `(teamId, email)` and `tokenHash` are unique. Deleting a team removes invitations; inviter deletion is restricted, and deleting the accepting user clears `acceptedById`.
- **Project** belongs to a team and has a creator. It includes a lifecycle status (`ACTIVE`, `ON_HOLD`, `COMPLETED`, `ARCHIVED`), optional start/due dates, and description. `(teamId, name)` is unique. The additional `(id, teamId)` unique key is referenced by tasks and meetings so their project and team must agree.
- **Task** belongs to one team/project, has a creator, and may be assigned to a user. It stores title, description, status, priority, deadline, category, and ordering position. Project/team deletion cascades; deleting an assignee clears the assignment; deleting its creator is restricted.
- **Meeting** belongs to a team/project and has a creator. Scheduling, status, audio storage metadata, and AI processing state are stored here. Audio bytes belong in Supabase Storage; the database stores only storage path, optional URL, MIME type, size, and metadata. Composite `(projectId, teamId)` and `(id, teamId)` keys enforce tenant consistency.
- **MeetingParticipant** joins a user to a meeting. A user can appear once per meeting; deleting either parent removes the participation.
- **Transcript** belongs to a meeting and stores one transcript version and processing status. `(meetingId, version)` is unique; meeting deletion removes transcript versions.
- **MeetingSummary** is separate from transcripts and stores versioned summary text, optional structured key points, and processing status. `(meetingId, version)` is unique and versions cascade with the meeting.
- **ActionItem** belongs to the same team as its meeting, may be assigned to a user, and stores the suggested title, description, deadline, priority, category, nullable AI confidence, workflow status, and optional converted task reference. A task may be referenced by only one action item; deleting it clears the reference.
- **Notification** belongs to a user and records type, content, optional JSON data, and `isRead`. Nullable unique `dedupeKey` values prevent repeated scheduled deadline/overdue alerts while allowing ordinary notifications. Notifications cascade with their user; `(userId, isRead)` and `(userId, createdAt)` support inbox queries.
- **AuditLog** records actor, team, action, resource reference, human-readable summary, optional JSON metadata, and timestamp. Team membership scopes dashboard activity feeds; deleting a team cascades its audit entries, and deleting an actor preserves the event with a null actor.
- **Session** represents a revocable login session and has an expiry, revocation timestamp, last-use timestamp, and optional client metadata. It owns refresh token records and cascades with its user.
- **RefreshToken** stores only a unique cryptographic hash, expiry/use/revocation timestamps, and a self-reference to the token that replaced it. Retaining consumed token hashes allows refresh reuse detection; revoking the parent session invalidates the entire rotation family.
- **PasswordResetToken** stores a unique SHA-256 token hash, one-hour expiry, optional used timestamp, and creation timestamp. Tokens cascade with their user and are indexed by user and expiry; only hashes are persisted.

## Enums and indexes

`TeamRole` is `ADMIN | MANAGER | MEMBER`; `ProjectStatus` is `ACTIVE | ON_HOLD | COMPLETED | ARCHIVED`; `TaskStatus` is `TODO | IN_PROGRESS | COMPLETED`; `Priority` is `LOW | MEDIUM | HIGH`; `MeetingStatus` is `SCHEDULED | IN_PROGRESS | COMPLETED | CANCELLED`; `AIProcessingStatus` is `PENDING | PROCESSING | COMPLETED | FAILED`; `ActionItemStatus` is `PENDING | APPROVED | REJECTED | CONVERTED`; `NotificationType` includes task assignment/deadline/overdue, meeting-summary-ready, and team-invitation notifications.

Indexes cover tenant IDs, project IDs, assignees, creators, status, due dates, team/status/deadline task filters, team/status/schedule meeting filters, summary recency, invitation/token expiry lookups, version/parent lookups, audit feed/resource lookups, and user notification read state. Unique constraints cover email, team membership, invite email per team, project name per team, transcript/summary versions, refresh token hashes, and notification dedupe keys.

The additive `20261125230000_dashboard_audit_notifications` migration creates `AuditLog` and adds the nullable `Notification.dedupeKey` column and unique index. The frontend gap-closure migration adds project lifecycle fields/indexes, user notification preferences, action-item confidence, and `PasswordResetToken`. Migrations are additive; existing migrations are not edited.

## Migration and client

Copy `.env.example` to `.env`. Set `DATABASE_URL` to the application connection URL and `DIRECT_URL` to the Supabase direct PostgreSQL connection. Use a transaction-pooler URL only for the application connection if needed; migrations use the direct URL.

- `npm run prisma:generate` generates the Prisma Client.
- `npm run prisma:migrate` creates/applies a development migration using the configured database.
- `npm run db:seed` seeds only when all `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`, `SEED_ADMIN_NAME`, and `SEED_TEAM_NAME` variables are provided.
- `npm run db:check` checks the configured database by querying it.
- Tests use `TEST_DATABASE_URL`/`TEST_DIRECT_URL` from `.env.test`; without them, they target only `localhost/aios_test`.

Do not commit `.env` or seed credentials. The migration SQL is generated from `schema.prisma`; apply it to a disposable/test database before production rollout.
