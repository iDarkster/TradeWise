# trading-core FEATURES — Module & Integration Guide

All six `trading-core` modules run inside OLD's modular monolith with database state isolated in the
`trading` PostgreSQL schema.

## 1. Enabled Modules (`TRADING_CORE_MODULES`)

Default: `market,wallet,charges,portfolio,trading,watchlist`.
Dependencies enforced at startup (`backend/src/modules/trading-core/config/modules.js`):

- `market`: standalone (instruments, quotes, movers, sectors, search, charts, sync)
- `wallet`: standalone (virtual cash balance + append-only wallet ledger)
- `charges`: standalone (versioned fee schedules + pre-trade/standalone estimator)
- `portfolio`: requires `market`, `wallet` (holdings, valuation, summary, allocation, analysis)
- `trading`: requires `wallet`, `charges`, `market`, `portfolio` (orders, execution, trades, positions, CSV export)
- `watchlist`: requires `market` (lists, items, quotes, membership)

Discovery endpoint: `GET /api/trading-core/modules` (always mounted behind OLD's `authenticate`)
returns `{ modules: string[], schedulerEnabled: boolean }`.

## 2. Lazy Wallet Initialization (`ensureWallet`)

OLD registration does not eagerly provision a `trading.wallets` row. Instead, an idempotent
`ensureWallet` middleware (`backend/src/modules/trading-core/middleware/ensureWallet.js`) runs after
`authenticate` on `wallet`, `portfolio`, `orders`, `trading`, `trades`, `positions`, `watchlists`,
and `POST /api/charges/estimate`:

- Uses `pg_advisory_xact_lock(hashtextextended('wallet-create:' || $userId, 0))` to serialize
  concurrent first-hit requests.
- Inserts the `trading.wallets` row + initial virtual balance (`DEFAULT_INITIAL_VIRTUAL_BALANCE`,
  `₹10,00,000.0000`) + `INITIAL_CREDIT` ledger entry atomically if missing.
- `npm run wallet:backfill` in `backend/` can also pre-populate wallets for all existing `public."User"`
  accounts.

## 3. Financial & Engine Invariants

- **Decimal-safe arithmetic:** Monetary values (`18,4` precision) use Postgres `NUMERIC` and bigint
  scaled arithmetic (`lib/decimal.js` on client, `utils/decimal.js` on server); never JS floats.
- **Frozen financial logic:** Charge rules (`BROKERAGE`, `STT`, `EXCHANGE_TXN`, `SEBI_FEE`,
  `STAMP_DUTY`, `DP_CHARGES`, `GST`), average buy cost, FIFO position tracking, and P&L-after-charges
  identities (`net worth − starting capital = unrealized + realized P&L after charges`) are preserved
  verbatim.
- **Idempotent order placement:** Every `OrderReviewDialog` submission generates a `clientOrderId`
  (`tw-...`) preserved across retries on network/5xx/429 failures.
- **Execution outcome honesty:** `POST /api/orders` may return HTTP 201 with status `EXECUTED`,
  `PENDING` (limit orders or market-closed in `REALISTIC` mode), or `REJECTED` (treated calmly in UI).
- **CSV Export:** `GET /api/trades/export` streams sanitized CSV (`Content-Disposition`,
  `X-Export-Truncated` header at cap, downloaded via `api.getBlob` + `downloadBlob`).

## 4. Scheduler Jobs (`ENABLE_SCHEDULER=true`)

| Job | Schedule / Cadence | Advisory Lock Key | Purpose |
|---|---|---|---|
| `market-quotes` | Market-hours polling | `720_001` | Refresh live quotes from active provider |
| `market-eod` | Daily EOD sync | `720_002` | Sync OHLCV daily candles & benchmarks |
| `outbox-retention` | Daily `03:30 IST` | `720_003` | Prune processed `outbox_events` > `OUTBOX_RETENTION_DAYS` (30d); warn on unprocessed > `OUTBOX_UNPROCESSED_RETENTION_DAYS` (90d) |
| `trading-matching` | Every `30s` | `720_004` | Match eligible `PENDING` limit orders against latest prices |
| `trading-expiry` | Every `5m` | `720_005` | Expire stale `PENDING` orders & release held funds/shares |

Admin job triggers and status live under `/api/admin/trading-core/jobs` (see `docs/trading-core/SERVER.md`).

## 5. Reconciliation & Seed Scripts (`backend/`)

- `npm run market:seed` — Seed initial NSE equities & indices (53 instruments).
- `npm run charges:seed` — Ensure active v1 `Default equity delivery` charge schedule exists (idempotent).
- `npm run wallet:backfill` — Ensure every user in `public."User"` has a `trading.wallets` row.
- `npm run wallet:reconcile` — Verify `sum(ledger deltas) === available/reserved/totalBalance` for every wallet.
- `npm run trading:reconcile` — Verify holdings (`quantity >= reservedQuantity >= 0`), pending buy/sell
  reservations vs held orders, closed positions, and non-negative balances across all users.

## 6. Intentionally Excluded from Integration

The following NEW features were excluded by project scope (OLD retains teammate-owned equivalents or
leaves them unimplemented):
- Price alerts (`CreateAlertButton`, `/alerts`)
- Notifications bell, `/notifications`, notification toasts, and post-trade notification polling
- Portfolio/performance `/analytics` page and daily snapshot jobs
- Admin console React UI (admin REST APIs remain mounted server-side)
- Duplicate auth, learning, quizzes, achievements, and leaderboard modules
