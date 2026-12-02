# TradeWise — Module Test Commands & Handoff Notes

This file is intentionally practical and concise. It tells contributors how to run checks and gives each module's implementing agent a place to leave a short handoff at module completion. It is not a chronological terminal log.

## General rules

- Run checks from the relevant workspace.
- Use isolated test data and the module's documented test database.
- Never run destructive integration tests against the development database.
- Do not commit `.env`, `.env.test`, credentials or database dumps.
- Record only commands actually run and their real outcomes.
- Keep closing notes concise: implementation, verification, known gaps and next dependency.
- The backend test suite refuses to start unless `DATABASE_URL` points at a database whose name ends with `_test`.

## Environment variables

The backend validates its environment at startup and exits with a clear
message when a value is missing or invalid. Copy `.env.example` to `.env`
(development) and `.env.test` (integration tests) and fill in real values.

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | yes | PostgreSQL connection string |
| `SESSION_SECRET` | yes | Keys the digest of the opaque session token (min. 32 characters) |
| `CSRF_SECRET` | yes | Derives the session-bound CSRF token (min. 32 characters) |
| `RATE_LIMIT_SECRET` | yes | Keys the HMAC digests of rate-limit identifiers (min. 32 characters) |
| `NODE_ENV` | no | `development` (default), `test` or `production` |
| `PORT` | no | HTTP port, default `5001` |
| `COOKIE_NAME` | no | Session cookie name, default `tw_session` |
| `COOKIE_SECURE` | no | Defaults to `true` in production, `false` otherwise |
| `COOKIE_SAME_SITE` | no | `lax` (default), `strict` or `none` (`none` requires `COOKIE_SECURE=true`) |
| `COOKIE_DOMAIN` | no | Unset keeps the cookie host-only |
| `CORS_ALLOWED_ORIGINS` | in production | Comma-separated allowed frontend origins; must not contain `*` |
| `TRUSTED_PROXIES` | no | Comma-separated IPs/CIDRs whose forwarded headers may be trusted |

## M0 — Project Foundation / backend database foundation

### Prerequisites

- Node version from `.nvmrc`.
- Docker Desktop running.
- Root environment files configured locally (not committed).
- PostgreSQL Docker service running from the repository root.

### Start PostgreSQL

From the repository root:

```bash
docker compose up -d
docker compose ps
```

The project PostgreSQL container maps host port `5433` to container port `5432`. Do not stop or reconfigure an unrelated local PostgreSQL service on port `5432`.

### Run backend checks

From `backend/`:

```bash
npm run typecheck
npm run build
npm run lint
```

### Run database integration tests safely

Create/configure a local root `.env.test` with a `DATABASE_URL` pointing only to the dedicated `tradewise_test` database, plus the `SESSION_SECRET`, `CSRF_SECRET` and `RATE_LIMIT_SECRET` values (see **Environment variables** above). Ensure that database exists and has the project's migrations deployed before running tests.

From `backend/`:

```bash
set -a
source ../.env.test
set +a
npx vitest run
```

**Never source the development `.env` for integration tests.** The order-execution suite creates, mutates and deletes test records, and the Module 1 suites create and remove accounts, sessions and rate-limit buckets.

The suite refuses to start when `DATABASE_URL` does not point at a database whose name ends with `_test`.

### Apply migrations

For the development database only, load the root `.env` and deploy:

```bash
set -a
source ../.env
set +a
npx prisma migrate deploy --config prisma7.config.ts
```

For a test database, source `.env.test` instead. Check the active `DATABASE_URL` target before running migration commands. Do not paste or print connection strings into chat or logs.

### Seed development test accounts

To populate the local development database with five standard test accounts (1 ADMIN + 4 USERs):

```bash
# From repository root:
npm run seed:dev

# Or from backend/:
npm run seed:dev
```

This operation is idempotent and safe for repeated local development runs. See [`docs/DEV_ACCOUNTS.md`](./DEV_ACCOUNTS.md) for the complete list of development credentials, roles, and testing scopes.

### Clear local registration rate limits

To clear local development registration rate-limit buckets (strictly guarded against production):

```bash
# From repository root:
npm run dev:ratelimit:clear

# Or from backend/:
npm run ratelimit:clear:dev
```

### M0 closing note — supplied project snapshot

- **Implemented:** PostgreSQL/Docker and Prisma 7 foundation; schema; five migrations; database checks/indexes/FK policies; ledger immutability triggers; portfolio creation service; order execution service.
- **Verified in the latest reported run:** 28/28 PostgreSQL integration tests passed; backend typecheck passed; backend production build passed; project owner confirmed all migrations were applied to the development database.
- **Known gaps / handoff:** frontend foundation is owned by the frontend teammate and must be confirmed separately. M6 still needs authenticated REST endpoints and integration with M4's market-data contract. Quiz/account lifecycle workflows are not yet fully implemented.
- **Closing status:** backend/database foundation complete; overall M0 frontend ownership confirmation remains with teammate.

## Module closing notes

The implementing agent for each module must replace the placeholder with a concise final handoff when the module is complete. Do not write a running terminal diary here.

### M1 — Identity & Access

- **Implemented:**
  - Backend: Registration, login, logout and password change; opaque database-backed sessions with sliding 30-day expiry and throttled activity writes; session-bound CSRF protection; profile read/update; PostgreSQL-backed login and registration rate limiting with keyed HMAC identifiers and trusted-proxy handling; a separate append-only `SecurityAuditLog`; interactive `admin:bootstrap` command; admin user management (search by full name, email, username; status/role filters; suspension and reactivation); admin audit-log inspection (case-insensitive substring action search); dev test account seeder (`npm run seed:dev`); dev rate-limit clearing utility (`npm run dev:ratelimit:clear`).
  - Frontend: Reconstructed foundation according to `SPECIFICATION.md` and `DESIGN.md`; complete auth flows (Login, Register with live password validation and human-readable rate-limit retry feedback); Settings pages (Profile with immutable email, Change Password, Active Sessions with revocation); Admin Portal (direct landing for admin role, User Management with combined filter form, loading states, and reset, User Details with suspend/reactivate modals, and Security Audit Logs with partial action search and clear filters); route guards; global navigation and profile dropdown.
- **Verification actually run:**
  - Backend integration tests: **232 passed / 232 total** across 13 test files (including 28 M0 regression tests, seed tests, and rate-limit clear tests).
  - Backend typecheck: passed (0 errors).
  - Backend lint: passed (0 errors).
  - Backend build: passed (production output generated).
  - Frontend unit/integration tests: **59 passed / 59 total** across 4 test suites.
  - Frontend typecheck: passed (0 errors).
  - Frontend lint: passed (0 errors).
  - Frontend build: passed (`tsc -b && vite build` succeeded).
  - Live API testing: verified against running server (`http://localhost:5001`) with cookie session authentication for `GET /api/admin/users?search=Alice` and `GET /api/admin/audit-logs?action=login` / `action=suspend`.
- **Known gaps / next dependency:**
  - Email verification, email change, forgot-password and password-reset flows are out of scope by decision; email is immutable through profile endpoints.
  - Account-closure workflow is tracked as an open decision in `docs/DECISIONS.md`.
  - M2 (Learning Management) and M4 (Market Data) are the next unblocked modules on the dependency roadmap.
- **Closing agent / date:** Antigravity, 2026-11-15.

### M2 — Learning Management

- **Implemented:**
  - Database: ER spec v1.2 with `Module` and `Lesson` schemas (`ContentStatus` enum: `DRAFT`, `PUBLISHED`, `ARCHIVED`), `LessonContentBlock` table supporting 6 block types (`MARKDOWN`, `CALLOUT`, `CODE`, `IMAGE`, `VIDEO`, `SCENARIO`), and `ON DELETE RESTRICT` constraints on scenario references.
  - Backend Validation & Utility: Reusable schema validators (`learning.validator.ts`) enforcing block-type specific configurations, ordering, slug formatting, and scenario reference constraints.
  - Backend Admin Management: Admin controllers, services, and routes for module and lesson CRUD, spaced order indexing, and publishing workflows enforcing circular publishing invariants (atomic publishing of parent module with initial draft lessons).
  - Backend Learner APIs: Learner catalogue, module detail, lesson content delivery (accessible to authenticated learners), lesson progress completion tracking, progress overview aggregations, and educational scenario candle delivery (`/api/learning/lessons/:lessonId/scenarios/:scenarioId`).
  - Frontend Admin UI: Module listing with live search and status filters (`DRAFT`, `PUBLISHED`, `ARCHIVED`), module detail editor with lesson management, lesson detail editor with publishing restriction guards, content block authoring modal for all 6 block types with live preview, block reordering, and `PublishModuleModal` for atomic publishing.
  - Frontend Learner UI: Curriculum catalogue with live search, progress summary card, module syllabus view, responsive lesson viewer rendering all 6 content block types, interactive candlestick chart with scenario playback controls (stepping, reset, show-all, annotations), and lesson completion tracking.
- **Verification actually run:**
  - Backend integration tests: **361 passed / 361 total** across 16 test files.
  - Backend typecheck: passed (`tsc --noEmit`, 0 errors).
  - Backend lint: passed (`npm run lint`, 0 errors).
  - Backend build: passed (`npm run build`, production output generated).
  - Frontend unit/integration tests: **80 passed / 80 total** across 6 test suites.
  - Frontend typecheck: passed (`tsc -b --pretty false`, 0 errors).
  - Frontend lint: passed (`eslint .`, 0 errors).
  - Frontend build: passed (`vite build`, production bundle generated).
  - End-to-end browser smoke test: full 15-point verification executed via Google Chrome against running frontend (`http://localhost:5173`) and backend (`http://localhost:5001`), capturing 25 screenshots and verifying admin authoring, publishing, learner catalogue, lesson block rendering, scenario chart playback, and completion tracking.
- **Known gaps / next dependency:**
  - Media assets rely on external HTTPS URLs (relational columns store URLs/metadata, not media binaries, as per architecture).
  - M3 (Assessment & Progress) is the next dependent module to build quizzes, questions, and attempts against published lessons.
- **Closing agent / date:** Antigravity, 2026-11-29.

### M3 — Assessment & Progress

- **Implemented:**
  - Database & Migration (`20261201000000_m3_assessment_system`): Extended `QuizStatus` (`DRAFT`, `PUBLISHED`, `ARCHIVED`), `Quiz`, `Question`, `Option`, `QuizAttempt`, `UserAnswer`, and added `QuizXpAward` with PostgreSQL partial unique indexes (`Quiz_one_current_per_lesson_idx`, `QuizAttempt_one_in_progress_per_user_quiz_idx`, `Option_one_correct_per_question_idx`) and check constraints.
  - Backend Validation & Scoring: Hand-written validators (`assessment.validator.ts`) enforcing 4 options and 1 correct option per question; pure deterministic scoring engine (`attemptScoring.service.ts`) using unrounded percentage pass threshold, zero negative marking, and one-time XP eligibility.
  - Backend Admin APIs (`/api/admin/quizzes`): Quiz CRUD, question/option authoring & reordering, transactional publish validation, published immutability, replacement cloning, archival, draft deletion, and learner-safe preview.
  - Backend Learner APIs (`/api/learning`): Quiz discovery, start/resume attempt, autosave answers, transactional idempotent submission with `FOR UPDATE` locking, expiry auto-submission, explicit abandonment, post-submission review, attempt history, `QuizXpAward` ledger & `/api/learning/xp` summary, and attempt-scoped `MarketScenario` delivery.
  - Frontend Admin & Learner UI: `AdminQuizzesPage`, `AdminQuizDetailPage`, `QuestionEditorModal`, `LessonQuizCard`, `QuizStartModal`, `QuizAttemptPage` (server-synced countdown timer & autosave), `QuizResultsPage`, `QuizHistoryPage`, `QuizScenarioViewer`, and `ProgressCard` XP badge integration.
- **Verification actually run:**
  - Backend test suite (`npm --prefix backend test` against `tradewise_test`): **377 passed / 377 total** across 20 test files (including M0/M1/M2 regression + M3 scoring/validation, admin quiz, and learner quiz/security/concurrency suites).
  - Backend typecheck, lint, and build: passed (0 errors).
  - Frontend test suite (`npm --prefix frontend test`): **85 passed / 85 total** across 7 test suites.
  - Frontend typecheck, lint, and Vite production build: passed (0 errors).
  - Browser smoke test: executed 30-step end-to-end Playwright verification against running servers (`http://localhost:5173`, `http://localhost:5001`), verifying admin quiz/question/publish/replacement, learner attempt/autosave/refresh/submit/XP/retake/expiry/abandon/history, M2 progress integration, and 375px mobile layout.
- **Known gaps / next dependency:**
  - Reusable cross-quiz Question Bank, randomization, and `Achievement` badge triggers are deferred to M3.1+.
  - M4 (Market Data) and M7 (Dashboard & Analytics) can now consume M3 assessment/XP summaries.
- **Closing agent / date:** Antigravity, 2026-12-01.

### M4 — Market Data

- **Implemented:** `trading` PostgreSQL schema (`instruments`, `market_quotes`, `price_history`, `market_sync_log`, `market_chart_cache`), Yahoo & fixture provider adapters, sync/seed/smoke scripts, scheduler jobs (`market-quotes`, `market-history`), REST `/api/market/*` and `/api/admin/trading-core/*` endpoints.
- **Verification actually run:** Backend integration suites (`npm --workspace=backend test`, `npm --workspace=backend run db:check`, live Yahoo acceptance sync: 53/53 history, 52/53 quote ticks in market-hours run).
- **Known gaps / next dependency:** Unofficial Yahoo feed is delayed/rate-limited at upstream discretion.
- **Closing agent / date:** Integrated via M1–M5 pipeline, 2026-12-02.

### M5 — Market Visualization

- **Implemented:** Scoped `.tc-root` client workspace under `frontend/src/features/trading-core/` covering Explore, All Stocks, Stock/Index Detail (`Lightweight Charts`), Search modal, Watchlists CRUD, and saved views behind `GlobalHeader` Markets area.
- **Verification actually run:** `npx --workspace=frontend tsc -b --force` (0 errors), `npx --workspace=frontend vitest run` (51 files / 323 tests pass), `npm --workspace=frontend run build` (797.81 kB main JS), Playwright + axe + pixelmatch acceptance on `tradewise_acceptance` (0 pixel regression in light login, 0 horizontal overflow in `.tc-root`).
- **Known gaps / next dependency:** `DataTable` scroll wrapper triggers `scrollable-region-focusable` in axe (verbatim upstream component); full app dark/light responsive coverage verified in Playwright.
- **Closing agent / date:** Integrated via M5 Stages 0–7, 2026-12-02.

### M6 — Paper Trading

- **Implemented:** Integrated `wallet`, `charges`, `portfolio`, and `trading` backend routes/services (default `TRADING_CORE_MODULES=market,wallet,charges,portfolio,trading,watchlist`, `GET /api/trading-core/modules`, idempotent `ensureWallet` guard, `charges:seed`/`wallet:backfill`/`wallet:reconcile`/`trading:reconcile` scripts, scheduler jobs `trading-matching` 30s / `trading-expiry` 5m / `outbox-retention` daily 03:30 IST) and frontend pages (`/holdings`, `/portfolio/analysis`, `/positions`, `/orders`, `/wallet`, `/charges`, plus `BalanceChip` & `TradePanel`/`TradeColumn`).
- **Verification actually run:** Full backend suite with `.env.test` (`62 files / 777 tests` pass), `npm --workspace=backend run typecheck`, `npm --workspace=backend run lint`, `npm --workspace=backend run build`, 5-run stability check, scratch acceptance journey (`register` -> `ensureWallet` -> market buy -> limit buy -> partial sell -> analysis -> limit cancel -> full close + CSV export -> golden charges), `wallet:reconcile` (12 wallets, 0 mismatches), `trading:reconcile` (19 orders, 14 trades, 5 holdings, 12 wallets, 0 mismatches), and `vite preview` smoke across all 11 routes.
- **Known gaps / next dependency:** Price alerts, notifications UI, `/analytics` snapshots, and trading admin UI remain out of scope; `OrderDetailSheet` `<dl>` structure triggers `definition-list` in axe (verbatim upstream component).
- **Closing agent / date:** Integrated via M5 Stages 0–7, 2026-12-02.

### M7 — Dashboard & Analytics

- **Implemented:** Pending.
- **Verification actually run:** Pending.
- **Known gaps / next dependency:** Complete aggregations depend on M2/M3/M4/M6 source data.
- **Closing agent / date:** Pending.

## Handoff format

Use this format and keep it brief:

```md
### Mx — Module Name
- **Implemented:** Main features and important files/services.
- **Verification actually run:** Exact commands and pass/fail result.
- **Known gaps / next dependency:** Remaining work, limitations or upstream dependency.
- **Closing agent / date:** Agent/model identifier and date.
```
