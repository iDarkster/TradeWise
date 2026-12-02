# trading-core server module (phase M2)

This document covers the *server* side of the trading-core integration:
the in-scope routes, how they are mounted on the host, the authentication
bridge, the database pool and the environment variables the module owns.
The database layer is documented separately in [`DATABASE.md`](./DATABASE.md).

## 1. What is mounted

The module lives at `backend/src/modules/trading-core/` and is mounted by the
host at `/api` from `backend/src/routes/index.ts`:

```ts
createTradingCoreRouter({
  requireAuth: resolveSession,   // host session resolver
  requireRole: requireRole,       // host RBAC
  requireCsrf: csrfGuard,        // host CSRF guard
  databaseUrl: getConfig().databaseUrl,
});
```

Routes (all under `/api`):

* `/market/*` — instruments, quotes, chart, history, search, movers, sectors, indices, status
* `/watchlists/*` — CRUD, membership, items
* `/orders/*` — place, preview, list, detail, cancel
* `/trading/config` — read trading config (admin update is under `/admin`)
* `/portfolio/*` — summary, holdings, allocation, analysis
* `/positions/*` — list, detail, summary
* `/trades/*` — list, detail, export
* `/wallet/*` — summary, transactions
* `/charges/*` — estimate, schedule
* `/admin/market/*`, `/admin/charges/*`, `/admin/trading/*`, `/admin/wallets/reconcile`,
  `/admin/settings/initial-balance`, `/admin/users/:id/wallet(+transactions,+adjust)`

Out of scope and **not** mounted: auth, users, learning, quizzes, notifications,
alerts, analytics, leaderboard, achievements, admin users/role/status/unlock/
sessions/audit-log/stats/system.

## 1b. Module flags & discovery

`TRADING_CORE_MODULES` (comma list; default `market,wallet,charges,portfolio,trading,watchlist`).
Only enabled modules' routes are mounted; disabled modules return the host's
normal 404. Dependencies enforced at init: `trading` requires `wallet`, `charges`,
`market`, `portfolio`; `portfolio` requires `market`, `wallet`; `watchlist`
requires `market`.

`GET /api/trading-core/modules` (always mounted behind authentication) returns:

```json
{
  "success": true,
  "data": {
    "modules": ["market", "wallet", "charges", "portfolio", "trading", "watchlist"],
    "schedulerEnabled": false
  }
}
```

## 1c. `ensureWallet` guard

`middleware/ensureWallet.js` runs after `authenticate` on `wallet`, `portfolio`,
`orders`, `trading`, `trades`, `positions`, `watchlists`, and `POST /api/charges/estimate`.
On a wallet-less user, it acquires `pg_advisory_xact_lock(hashtextextended('wallet-create:'||userId,0))`
and creates `trading.wallets` + `INITIAL_CREDIT` via `getOrCreateWallet`. Common path
is one `SELECT` (`wallets.findByUserId`); host registration is untouched (`wallet:backfill`
is the bulk path). Deactivated/deleted accounts are rejected by `authenticate` with `401`
before `ensureWallet` runs.

## 1d. Scheduler

Started only when `ENABLE_SCHEDULER=true` (or `TRADING_SCHEDULER_ENABLED=true`)
and the owning module (`market` or `trading`) is enabled and `NODE_ENV !== 'test'`.
Jobs:
* `market-quotes` (60 s), `market-history` (weekdays 16:15 IST + bounded catch-up), `market-profiles` (weekly)
* `trading-matching` (30 s, `FOR UPDATE SKIP LOCKED`, bounded 500/run), `trading-expiry` (5 min),
  `outbox-retention` (daily 03:30 IST, deletes processed `> OUTBOX_RETENTION_DAYS` default 30
  and unprocessed `> OUTBOX_UNPROCESSED_RETENTION_DAYS` default 90 logged at `warn`)
Health in `trading.scheduler_job_status`.

## 1e. Admin API contract (for teammate 2 — no admin UI mounted)

All `/api/admin/*` endpoints below require an authenticated host session with `role = 'ADMIN'`
(returns `401 UNAUTHENTICATED` without session, `403 FORBIDDEN` for non-admin, `403 CSRF_TOKEN_INVALID`
on writes missing `X-CSRF-Token`):

| Endpoint | Purpose | Example response (`data`) |
|---|---|---|
| `GET /api/admin/market/status`, `GET/POST/PATCH /api/admin/market/instruments*`, `POST /api/admin/market/refresh` | Instrument catalogue + sync | `{ "total": 53, "active": 53 }` |
| `GET/POST/PUT/DELETE /api/admin/charges/schedules*`, `POST /api/admin/charges/schedules/:id/activate`, `POST /api/admin/charges/preview` | Versioned charge schedules | `{ "id": "...", "version": 1, "status": "active", "rules": [...] }` |
| `GET /api/admin/trading/orders*`, `GET /api/admin/trading/trades`, `GET /api/admin/trading/stats`, `GET/PUT /api/admin/trading/config`, `POST /api/admin/trading/match`, `POST /api/admin/trading/reconcile` | Trading supervision & config (`PRACTICE` \| `REALISTIC`) | `{ "mode": "PRACTICE", "priceBandPercent": "20", "maxOrderValue": "10000000.0000" }` |
| `GET /api/admin/users/:id/wallet`, `GET /api/admin/users/:id/wallet/transactions`, `POST /api/admin/users/:id/wallet/adjust` | User wallet inspection & manual credit/debit (auto-creates wallet if missing) | `{ "wallet": { "availableBalance": "1000500.0000" }, "entry": { "entryType": "ADMIN_CREDIT" }, "replayed": false }` |
| `GET/PUT /api/admin/settings/initial-balance`, `GET /api/admin/wallets/reconcile` | Initial virtual balance & ledger reconcile | `{ "ok": true, "walletsChecked": 8, "problems": [] }` |

## 2. Authentication bridge

The module was written against its own `authenticate`/`requireRole`/`csrfGuard`
and a Bearer access token. On the host these are replaced with delegates:

* `context.js` holds the host's `requireAuth`/`requireRole`/`requireCsrf` and
  the database URL. It is initialised once by the facade (`index.ts`).
* `middleware/authenticate.js` runs the host chain and attaches
  `req.user = { id, role: 'user'|'admin', email }`. `USER`/`ADMIN` (host
  enum) are mapped to `user`/`admin`.
* `middleware/requireRole.js` compares against the mapped role.
* The host's `resolveSession` already rejects deactivated (`isActive=false`)
  and soft-deleted (`deletedAt`) accounts, so no extra query is needed.
* CSRF is the host's session-bound token (`X-CSRF-Token`).

The module's own ` authenticate`/`requireRole`/`csrfGuard` still exist for
standalone use (the module's tests inject the host chain through the facade).

## 3. Financial logic is frozen

The ported services, repositories and SQL are byte-for-byte except for the
adapter categories E1–E11 (auth delegate, CSRF, config, logging, error
boundary, validation, ZodError shape, outbox config, pool, context, route
mounting). No arithmetic, rounding, state machine or ledger rule was changed.
The module's own test suite (390 tests) exercises these paths.

## 4. Database

* Module pool: `db/pool.js` — a lazy `Proxy` over `node-postgres` with
  `options: '-c search_path=trading,public'` and `TRADING_DB_POOL_MAX` connections.
  The pool is created on first use, after the facade injects `databaseUrl`.
* `trading.user_directory` (view over `public."User"` + `public."Profile"`) is
  the **only** identity surface the module touches. No `public."User"` writes.
* Migrations: `backend/db/trading-core/migrations/`, run with
  `npm run db:trading:migrate`. Migration `1764600000014_user-directory.sql`
  adds the view.

## 5. Environment variables owned by the module

Set in `.env` / `.env.test` (see `.env.example`):

* `MARKET_DATA_PROVIDER` — `yahoo` (default) or `mock` (tests). The host's
  existing value `fixture` is accepted as an alias for `mock`.
* `MARKET_TIMEZONE` — default `Asia/Kolkata`.
* Optional tuning: `QUOTE_FRESH_SECONDS_OPEN`, `QUOTE_FRESH_SECONDS_CLOSED`,
  `QUOTE_STALE_AFTER_SECONDS`, `CHART_CACHE_SECONDS_INTRADAY`,
  `CHART_CACHE_SECONDS_DAILY`, `PROVIDER_TIMEOUT_MS`,
  `PROVIDER_MAX_CONCURRENCY`, `TRADING_DB_POOL_MAX`,
  `OUTBOX_RETENTION_DAYS` (default 30), `OUTBOX_UNPROCESSED_RETENTION_DAYS` (default 90).

The module does not read the host's secrets.

## 6. Error boundary

`middleware/errorHandler.js` delegates anything it does not own to `next(error)`,
so the host's `ApiError`/Prisma handling (401/403/CSRF/500 shapes) stays
byte-identical. `ZodError` details use the host's `{fields:{...}}` shape
(E6), not the source project's array.

## 7. Tests

```bash
cd backend
set -a; . ../.env.test; set +a
npx vitest run tests/tradingCore   # 41 files, 390 tests
```

Ported from the source project: 31 suites (auth, market, charges, wallet,
trading, watchlists, money, decimal-predicates, migrationCycle, schema) with
mechanical path/auth/db adaptations. Plus 3 adapter suites (route matrix, host
integration, IDOR) added in this phase.

Excluded suites, with reasons:
* `wallet.registration-rollback` — tests the source project's
  registration→wallet hook (S3), not re-planted in this phase.
* `outbox-events` — tests the outbox *consumer* (out of scope; no consumer yet).

Concurrency: the atomicity/concurrency/db suites pass 10 consecutive runs.

## 8. Known follow-ups (later phases)

* Registration hook (S3) — wallets are created lazily instead.
* Outbox consumer, scheduler jobs, notifications — M3/M4+.
* Seeds/scripts, client code — M3/M4+.
* H1 (stray public tables) — stopped; requires a decision before any cleanup.
* H2 — the uncommitted `20261120000000_m4_market_data_instruments` migration
  footprint is documented; its Prisma twin tables are untouched.
