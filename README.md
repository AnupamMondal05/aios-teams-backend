# AI Operating System for Teams — Backend

Node.js/Express API using PostgreSQL on Supabase and Prisma. The backend lives in this directory and runs as an ES module project.

## Setup

1. Use Node.js 20.19 or newer (required by the current Vitest toolchain). The API defaults to port `5000`.
2. Copy `.env.example` to `.env` and set your Supabase PostgreSQL connection strings and secrets. Keep `.env` private.
3. Install dependencies with `npm install`.
4. Generate the Prisma Client with `npm run prisma:generate`.
5. Apply migrations with `npm run prisma:migrate`.
6. Run the server using `npm run dev`.

The Supabase direct connection string is used by Prisma migrations; `DATABASE_URL` is used by the application. For a Supabase pooler, use its session-pool URL (port `5432`) or transaction-pool URL (port `6543`) in `DATABASE_URL`, and retain the direct connection URL in `DIRECT_URL`. Supabase pooler URLs default to a Prisma pool of 5 connections and a 30-second pool wait to avoid Prisma's CPU-derived connection burst; override these with `DATABASE_CONNECTION_LIMIT` and `DATABASE_POOL_TIMEOUT_SECONDS`, or set those query parameters directly in the URL. For Prisma 6, the app removes the legacy `pgbouncer=true` flag and adds `sslmode=require` for Supabase pooler URLs when those settings are absent.

For integration tests, copy `.env.test.example` to `.env.test` and configure a **separate disposable test database**. Either use `TEST_DATABASE_URL`/`TEST_DIRECT_URL` (as shown in the template) or `DATABASE_URL`/`DIRECT_URL` inside `.env.test`; test settings must not point to the application database. The test setup never falls back to the application database; without test URLs, it uses only the local database `aios_test`.

Team invitations use the console email adapter by default. To send real email, set `EMAIL_PROVIDER=smtp`, `SMTP_HOST`, and `SMTP_FROM`; configure SMTP credentials in the ignored `.env`. Invitation expiry and frontend URL are controlled by `INVITATION_TTL_HOURS` and `APP_BASE_URL`.

Meeting audio is stored in the configured private Supabase Storage bucket. Upload size is controlled by `AUDIO_MAX_SIZE_MB`. AI uses local mock adapters by default; live adapters require the proposed contracts in `docs/AI_INTEGRATION.md` to be confirmed and the server-side AI URLs and API keys to be configured.

## Available commands

- `npm run dev` — start with Nodemon.
- `npm start` — start the API.
- `npm test` — run tests.
- `npm run test:integration` — run the API/integration selectors; database-backed suites are skipped unless a separate `.env.test` database is configured.
- `npm run test:coverage` — run tests and print the V8 coverage report.
- `npm run prisma:migrate` — create/apply a development migration.
- `npm run prisma:generate` — generate Prisma Client.
- `npm run db:seed` — optionally seed a configured admin and team.
- `npm run db:check` — query PostgreSQL and report connectivity.

`GET /api/v1/health` executes a database query and reports health only when PostgreSQL is reachable. The frontend origin defaults to `http://localhost:5173`; CORS credentials are enabled. Browser requests that refresh a session must use credentials (for example, `fetch(..., { credentials: 'include' })`); refresh tokens are set only in an HttpOnly cookie and access tokens are returned in JSON.

Dashboard endpoints are membership-scoped: `/api/v1/dashboard/overview`, `/tasks`, `/team-productivity`, `/upcoming-deadlines`, and `/recent-activities`. Notification inbox endpoints are under `/api/v1/notifications`. The optional scheduled deadline/overdue job is controlled by `NOTIFICATION_JOB_ENABLED`, `NOTIFICATION_JOB_INTERVAL_MS`, and `DEADLINE_REMINDER_HOURS`; notifications are deduplicated in PostgreSQL.

See `docs/API_DOCUMENTATION.md` for the endpoint catalog and `postman/AIOS-Teams.postman_collection.json` for an importable Postman collection. Import the accompanying environment template and supply your own local API URL and credentials.

The frontend contract source of truth is [docs/FRONTEND_CONTRACT.md](./docs/FRONTEND_CONTRACT.md). It documents response envelopes, pagination, role requirements, and membership-scoped `404` behavior.

To prepare the integration database, set `DATABASE_URL` and `DIRECT_URL` to the values in `.env.test` and run `npx prisma migrate deploy` before `npm run test:integration`. The integration suite is skipped unless `TEST_DATABASE_URL` is configured.
