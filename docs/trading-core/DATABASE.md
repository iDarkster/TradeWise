# The `trading` database schema

Owner: the trading-core integration (`feat/integrate-trading-core`).
Scope of this document: the PostgreSQL schema named `trading`, how it is
created, how it is verified, and the rules a contributor must follow.

---

## 1. Purpose and scope

The trading modules (market data, watchlists, wallets, charges, orders,
trades, positions, holdings) were built in a separate project that used raw SQL
migrations. They rely on database features that Prisma's schema language cannot
express:

* `CHECK` constraints that encode business rules (order state shape, holdings
  arithmetic, charge-rule shape, GST shape),
* partial unique indexes (`one active schedule per segment`, `one open position
  per user+instrument`, `one default watchlist per user`, outbox dispatch),
* `BEFORE UPDATE/DELETE/TRUNCATE` triggers that make the ledgers and the audit
  log append-only, plus the order state machine and the charge-schedule
  lifecycle guard,
* `GENERATED ALWAYS AS … STORED` columns (`wallets.total_balance`),
* `clock_timestamp()` defaults that keep a ledger chain ordered inside one
  transaction.

Rather than teach Prisma about all of that, **every trading object lives in a
dedicated schema named `trading`**, with its own migration runner
(`node-pg-migrate`) and its own migration history table
(`trading.trading_migrations`). Prisma keeps owning `public` exactly as before:
it does not model, migrate, diff or introspect the `trading` schema.

This split is verified, not assumed — see §8.

## 2. Ownership

| Area | Schema | Migrated by | Modelled in `schema.prisma` |
|---|---|---|---|
| Identity, learning, quizzes, audit (`"User"`, `"Profile"`, …) | `public` | `prisma migrate` | yes |
| Everything in this document | `trading` | `node-pg-migrate` | **no** |

The Prisma schema carries a comment block at the top pointing here. Do not add
models for `trading` tables: a Prisma model would make `prisma migrate` believe
it owns the table and start generating conflicting migrations.

## 3. Prerequisites and privileges

* **PostgreSQL ≥ 14**; the project runs **17** (`postgres:17-alpine`).
* The database role needs `CREATE` on the database (and `CREATEDB` for the
  test suite, which creates a throwaway database for the rollback test).
* Extensions are created **in `public`** by the first migration:
  `pgcrypto` (`gen_random_uuid()`), `citext` (case-insensitive watchlist names),
  `pg_trgm` (instrument search indexes). They are trusted contrib extensions, so
  a database-level `CREATE` grant is enough — no superuser required.
  If the extensions already exist in another schema, the migrations are no-ops
  but `gin_trgm_ops` must stay resolvable, which is why the migrator runs with
  `search_path = trading, public` (see §5).

## 4. Table inventory

Present in the `trading` schema, one line each. "Module" names the feature that
owns the rows.

### Reference data

| Table | Purpose | Module |
|---|---|---|
| `instruments` | Tradable catalogue: `(exchange, symbol)` unique, indices are never tradable | Market |
| `market_quotes` | Latest provider quote per instrument (1:1) | Market |
| `price_history` | Daily candles, PK `(instrument_id, trade_date)` | Market |
| `market_chart_cache` | Cached chart payloads, PK `(instrument_id, range)` | Market |
| `market_sync_log` | Market sync run log | Market |

### Platform / operations

| Table | Purpose | Module |
|---|---|---|
| `platform_settings` | Key/value config; seeds `initial_virtual_balance` and `trading_config` | Platform |
| `admin_audit_log` | Append-only admin audit trail for trading operations | Platform |
| `scheduler_job_status` | Last run/status per background job (job-run contract) | Platform |
| `outbox_events` | Transactional outbox written by the trading engine | Trading |

### Money

| Table | Purpose | Module |
|---|---|---|
| `wallets` | One wallet per user; `total_balance` is a stored generated column | Wallet |
| `wallet_transactions` | Append-only cash ledger, idempotency key per wallet | Wallet |
| `charge_schedules` | Versioned fee schedules: `draft → active → retired` | Charges |
| `charge_rules` | Rules per schedule; editable only while the schedule is a draft | Charges |

### Trading

| Table | Purpose | Module |
|---|---|---|
| `orders` | What the user asked for; mutable only `PENDING → terminal` | Trading |
| `trades` | What executed; append-only, one per order, charge snapshot | Trading |
| `holdings` | Current shares + cost basis per user+instrument; never deleted | Trading |
| `holding_transactions` | Append-only share ledger behind `holdings` | Trading |
| `positions` | Buy-to-sell lifecycle records with realized P&L | Trading |

### Watchlists

| Table | Purpose | Module |
|---|---|---|
| `watchlists` | Per-user lists, `citext` name, at most one default | Watchlist |
| `watchlist_items` | `(watchlist, instrument)` unique, cascades with the list | Watchlist |

**Not** part of this schema (and must not be added): `notifications`,
`price_alerts`, `announcements`, `quizzes`, `learning_*`, `leaderboard_*`,
`achievements`, `portfolio_snapshots`, `refresh_tokens`,
`password_reset_tokens`, `users`. Identity is OLD's `public."User"`; the rest
belongs to other modules.

## 5. The foreign-key contract to `public."User"`

* Every user reference is a `uuid` column (`user_id`, `created_by`,
  `activated_by`, `actor_id`, `updated_by`) with a real foreign key to
  **`public."User"(id)`** — 13 of them. `ON DELETE RESTRICT` for ownership,
  `ON DELETE SET NULL` for authorship, exactly as the original project defined.
* No `users` table exists in `public`. Do not create one, and do not create a
  `users` view to pretend otherwise: views cannot be foreign-key targets.
* Delete behaviour is deliberate. A user with a wallet, watchlist or trading
  history cannot be deleted; the account-lifecycle workflow has to close or
  anonymise first.
* OLD's account model is `isActive` + `deletedAt`, not a status enum. Nothing in
  `trading` reads account status; authorization belongs to the API layer.

## 6. Search path

The schemas are used through an explicit search path, never by accident:

```ts
import { TRADING_SEARCH_PATH, tradingPoolOptions } from "../modules/trading-core/db/searchPath.js";

TRADING_SEARCH_PATH // "trading,public"

const pool = new Pool({ connectionString, ...tradingPoolOptions() });
// → options: "-c search_path=trading,public"
```

`trading` is first so unqualified table names inside trigger functions resolve
to the trading tables; `public` is second so `gen_random_uuid()`, `citext`,
`gin_trgm_ops` and `"User"` stay visible. The migrator uses the same pair.
One function needs it even at runtime and pins it itself:
`trading.charge_rules_only_in_draft()` (`ALTER FUNCTION … SET search_path`).

## 7. How to migrate, roll back and reset

All commands run from `backend/` and read the project's existing
`DATABASE_URL` (Prisma's `?schema=public` parameter is stripped by the wrapper;
the URL is never logged).

| Command | What it does |
|---|---|
| `npm run db:trading:migrate` | Apply pending trading migrations |
| `npm run db:trading:down` | Roll back **one** migration |
| `npm run db:trading:down -- 3` | Roll back three |
| `npm run db:trading:down -- all` | Roll back everything (leaves an empty schema plus `trading_migrations`) |
| `npm run db:trading:status` | Applied vs on-disk migrations, with the target database |
| `npm run db:migrate:all` | `prisma migrate deploy`, then `db:trading:migrate` |
| `npm run db:check` | Structural gate: tables, enums, triggers, functions, extensions, user FKs; exits 1 on any gap |
| `npm run db:reset:all` | Guarded full reset (see §9) |

node-pg-migrate is invoked with:
`-m backend/db/trading-core/migrations -s trading public --create-schema
--migrations-schema trading -t trading_migrations -d <private var>`.

`node-pg-migrate` runs each migration in a single transaction by default, so a
failed file leaves no partial DDL.

## 8. Why the split is verified

The decision was validated on a throwaway database before any of this landed:

| Check | Result |
|---|---|
| `prisma migrate status` with the trading schema present | `Database schema is up to date!` |
| `prisma migrate diff --from-migrations … --to-schema …` with and without the schema | byte-identical output; **0** references to `trading` |
| `prisma migrate dev --create-only` | produced a migration containing only OLD's pre-existing `updatedAt` default drift; **0** references to `trading` |
| `prisma db pull --print` | 29 models, **0** objects from `trading` |

Recorded caveat: OLD's migration history already drifts from `schema.prisma`
on five `updatedAt`/`id` defaults (`Lesson`, `LessonContentBlock`,
`LessonProgress`, `MarketScenario`, `Module`). That drift predates this work and
is unaffected by the trading schema — the diff is identical with and without it.

## 9. The `prisma migrate reset` hazard (read before resetting)

`prisma migrate reset` drops and rebuilds the `public` schema with `CASCADE`.
Measured behaviour with the trading schema present:

* the `trading` **tables survive**, because they belong to another schema;
* the foreign keys from trading tables to `public."User"` are **silently
  dropped** by the cascade;
* the tables keep their rows, so the database ends up with wallets, orders and
  ledgers whose `user_id` no longer references anything, and inserting a bogus
  `user_id` then succeeds.

That is why `npm run db:reset:all` exists and does the steps in this order:

1. `DROP SCHEMA IF EXISTS trading CASCADE` — the trading side is disposable in
   development, so remove it deliberately instead of leaving orphans;
2. `prisma migrate reset --force` (rebuilds `public`; note that Prisma 7 takes
   its seed hook from `prisma7.config.ts`, which does not define one, so a
   reset leaves `public` empty — run `npm run seed:dev` yourself if you want
   the five development accounts);
3. `db:trading:migrate`, then `db:check`.

The script refuses to run when `NODE_ENV=production`, and also refuses unless
the database name matches `/dev|test|local|spike|e2e/i`. This repository's
default names (`tradewise`, `tradewise_test`) do not match, so the script
requires the explicit `--allow-non-matching-name` flag there — a deliberate
second confirmation, not a bug.

Never run `prisma migrate reset` against a database that holds trading data you
want to keep.

## 10. Rules for contributors

1. **Never edit an applied migration.** Add a new timestamped file; the migrator
   checks order and refuses to run out of sequence.
2. **Ledgers are append-only**: `wallet_transactions`, `holding_transactions`,
   `trades` and `admin_audit_log` reject `UPDATE`, `DELETE` and `TRUNCATE` at the
   database level. Corrections are compensating rows.
3. **Orders and positions are history**: an order is deleted never; a terminal
   order and a closed position are frozen. Only `PENDING → terminal` and
   `draft → active → retired` transitions exist.
4. **Money is `NUMERIC(18,4)`**: read it from `pg` as a **string** and compute
   with decimal arithmetic. Never put a JavaScript `number` near a money column.
5. **Lock order**: `orders → wallets → holdings`. Any new transaction that takes
   several row locks must follow the same order to avoid deadlocks. Ledger rows
   are appended inside the same transaction as the state change they describe.
6. **One transaction per mutation**: cash, shares, ledgers, the order row and the
   outbox event commit together or not at all.
7. **IST day boundaries are computed in SQL** (`AT TIME ZONE 'Asia/Kolkata'`),
   never from the Node clock.
8. **No `public` objects from trading migrations.** If a migration needs
   something in `public`, qualify it (`public."User"`) and explain why.
9. `db:check` must pass before you push; `tests/tradingCore` must stay green.

## 11. Reading these tables from another module

Teammate 2's modules (notifications, admin console, analytics) can read trading
data without taking a dependency on the trading code:

* **Preferred:** call the trading HTTP API.
* **Read-only SQL:** schema-qualify everything (`SELECT … FROM trading.orders`)
  and run with `search_path = trading,public`. Do not write to these tables from
  another module; the triggers and CHECKs encode invariants a foreign writer
  will violate.
* **Views:** if a stable read model is wanted, add a `trading`-owned view in a
  new migration rather than a `public` table.

## 12. The outbox contract

`trading.outbox_events` is written **inside** the trading transaction, so an
event exists if and only if the state change committed.

* Columns: `id`, `user_id` (nullable), `event_type`, `payload jsonb`,
  `created_at` (`clock_timestamp()`), `processed_at`, `attempts`,
  `last_error`, `next_attempt_at`, `failed_at`.
* `event_type` is currently restricted to `ORDER_PLACED`, `ORDER_EXECUTED`,
  `ORDER_REJECTED`, `ORDER_CANCELLED`. The notifications module owns the
  consumer and must extend the CHECK in **its own** migration when it adds
  event types:

  ```sql
  ALTER TABLE trading.outbox_events DROP CONSTRAINT outbox_events_event_type_check;
  ALTER TABLE trading.outbox_events ADD CONSTRAINT outbox_events_event_type_check
    CHECK (event_type IN ('ORDER_PLACED','ORDER_EXECUTED','ORDER_REJECTED','ORDER_CANCELLED',
                          'NOTIFICATION_CREATED'));
  ```

* Consumer requirements:
  1. claim work with `SELECT … WHERE processed_at IS NULL AND failed_at IS NULL
     AND next_attempt_at <= now() ORDER BY created_at, id FOR UPDATE SKIP LOCKED`;
  2. do the work, then set `processed_at`;
  3. on failure increment `attempts`, set `last_error` and `next_attempt_at`
     (backoff), and set `failed_at` when giving up;
  4. `outbox_events_due_idx` is the partial index for that query — keep the
     predicate compatible with it.
* Notifications, price alerts and announcements are **not** in this schema and
  are not part of this phase.

## 13. Verification

| Check | Command |
|---|---|
| Structure | `cd backend && npm run db:check` |
| Invariants | `cd backend && set -a && . ../.env.test && set +a && npx vitest run tests/tradingCore` |
| Reversibility | the same suite's `migrationCycle.test.ts` (creates and drops a scratch database) |
| Prisma independence | `npx prisma migrate status --config prisma7.config.ts`, `npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --config prisma7.config.ts --script` |

## 14. Known environment caveats

* The local development database (`tradewise` on port 5434) already contained
  objects and migration-history rows from an earlier experiment: a
  `_prisma_migrations` entry (`20261120000000_m4_market_data_instruments`) with
  no matching folder, `public` tables from the other project (`users`, `orders`,
  `wallets`, …) and M2 objects whose migration row is missing. Because of that,
  `prisma migrate deploy` cannot be run there without a decision from the owner
  (`prisma migrate resolve` or a fresh database); the trading half of
  `db:migrate:all` is unaffected.
* Dropping the shared extensions is part of the baseline migration's `down`
  (kept verbatim from the source project). On a database where another schema
  depends on `citext` (for example leftover `public.users`), the final rollback
  step will fail; drop the schema instead (`db:reset:all`, or
  `DROP SCHEMA trading CASCADE`).

## 15. Quarantine of the legacy `public` NEW-schema snapshot

An earlier experiment (tracked in `_prisma_migrations` under
`20261120000000_m4_market_data_instruments`, absent from the repository) created
lowercase NEW-project tables and enums directly in `public` alongside OLD's
capitalised Prisma tables (`users`, `wallets`, `orders`, `instruments`,
`price_history`, …). To eliminate schema ambiguity without deleting any legacy
rows, those 40 tables and 29 legacy-only enums were **quarantined** (moved,
nothing dropped/truncated/deleted) into a dedicated `legacy_new_snapshot` schema,
and `public.sync_user_to_legacy()` had its `search_path` pointed at
`legacy_new_snapshot, public`.

* Nothing was deleted; `legacy_new_snapshot` is not on any application or module
  `search_path`.
* **Rollback:** the exact generated move and reverse scripts live outside the
  repo at `/Users/layyzy/tradewise_migration_notes/quarantine_public_strays.sql`
  and `/Users/layyzy/tradewise_migration_notes/rollback_quarantine.sql` (full
  pre-quarantine `pg_dump` under `/Users/layyzy/tradewise_migration_notes/backups/`):
  ```bash
  psql -v ON_ERROR_STOP=1 -1 -f /Users/layyzy/tradewise_migration_notes/rollback_quarantine.sql
  ```
* **Permanent removal:** dropping `legacy_new_snapshot` is a later, explicit
  owner decision to be taken only after confirming a fresh backup exists.
* **Recurrence guard:** `npm run db:check` enforces a `shadow-table` check that
  fails (exit 1) if any table or view name exists in both `public` and
  `trading`.
