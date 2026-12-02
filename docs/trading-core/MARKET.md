# trading-core MARKET module (runtime)

This document covers the **market data** runtime of the `trading-core` module:
the provider, freshness/stale rules, scheduled jobs, seed/sync/smoke scripts,
environment variables, endpoint table and operational notes. The database
layer is documented in [`DATABASE.md`](./DATABASE.md); mounting/auth in
[`SERVER.md`](./SERVER.md).

## 1. What the module provides

* Instruments (NSE/BSE equities + NIFTY50/BANKNIFTY/SENSEX indices) with
  profiles, sectors, industries.
* Live-ish quotes (delayed, from an unofficial provider).
* Daily price history and 1D intraday charts.
* Search, movers, sectors, indices, market status.
* Admin market API (add/edit instruments, sync triggers).

Market data is sourced from `yahoo-finance2` (UNOFFICIAL, delayed, educational
use only). Requires Node 18+.

## 2. Module flags

`TRADING_CORE_MODULES` (comma list; default `market` in development, `market`
in non-test; tests default to all modules). Allowed: `market`, `watchlist`,
`wallet`, `charges`, `trading`, `portfolio`. Dependencies enforced at init:
`trading` requires wallet+charges+market+portfolio; `portfolio` requires
market+wallet; `watchlist` requires market. Disabled modules' routes return the
host's normal 404.

## 3. Scheduler (jobs)

Started only when `ENABLE_SCHEDULER=true` (or `TRADING_SCHEDULER_ENABLED=true`)
AND the `market` module is enabled AND `NODE_ENV !== 'test'`. Single process
assumption; advisory locks make multi-instance safe.

| Job | Schedule | What it does |
|---|---|---|
| market-quotes | every 60 s | Skips when market closed and all quotes within the closed freshness window; otherwise refreshes all active instruments in batched provider calls. |
| market-history | weekdays 16:15 IST + bounded startup catch-up | Upserts daily history; catch-up only when newest price_history date is older than the last expected trading day. |
| market-profiles | weekly | Refreshes instrument profiles. |

Job health: `trading.scheduler_job_status` (job_name, last_status, run_count,
failure_count, consecutive_failures, last_duration_ms, last_details, last_error).
Sync runs recorded in `trading.market_sync_log` (job, status, started_at,
finished_at, details, error).

## 4. Scripts

* `npm run market:seed` — idempotent. Inserts the curated universe (50
  equities + 3 indices) with symbol/exchange/provider_symbol/type, validates
  every symbol against the provider (skips+reports failures), then profile
  sync, quote refresh and 1-year daily history sync. Re-run: `inserted=0 existing=N`.
* `npm run market:sync -- --quotes | --history | --profiles` — manual runs,
  same code paths as the jobs, recorded in market_sync_log.
* `npm run market:smoke` — hits the REAL provider for 3 equities + 1 index and
  prints normalised output (price, asOf, marketState); non-zero exit on failure.

Provider selection: `MARKET_DATA_PROVIDER` (yahoo | mock; `fixture` accepted as
alias of mock). Scripts refuse the mock provider when NODE_ENV=production.

## 5. Environment variables (names + defaults)

* `MARKET_DATA_PROVIDER` — yahoo (default) / mock (tests only)
* `MARKET_TIMEZONE` — Asia/Kolkata
* `TRADING_CORE_MODULES` — market (default)
* `ENABLE_SCHEDULER` — false (default)

## 6. Endpoint table (sample)

* `GET /api/market/status` — exchange/state/isOpen/timezone/asOf
* `GET /api/market/indices` — list
* `GET /api/market/sectors`
* `GET /api/market/stocks?pageSize=5&sort=changePercent`
* `GET /api/market/search?q=reli`
* `GET /api/market/movers?type=gainers&limit=5`
* `GET /api/market/instruments/by-symbol/NSE/RELIANCE` — incl. stats
* `GET /api/market/instruments/:id/chart?range=1D` — points + sessionDate + previousClose
* `GET /api/market/instruments/:id/chart?range=1Y`
* `GET /api/market/instruments/:id/history?from=...&to=...`

All responses include `meta.dataNotice`.

## 7. Coexistence with OLD's own Instrument model

OLD's `public.Instrument` (Prisma) is a separate catalogue used by lessons/
scenarios/watchlists/orders. The trading module uses `trading.instruments`.
They coexist; no migration of OLD data is performed.

## 8. Operational notes

* Single process; advisory locks make multi-instance safe.
* Connection budget: module uses its own pool with search_path=trading.
* If Yahoo rate-limits: reduce frequency, check market_sync_log, retry later.
* Disabled modules return 404 under the default flag.

## 9. Enabling other modules later

Set `TRADING_CORE_MODULES=market,watchlist,wallet,charges,trading,portfolio` and
restart. Dependencies are validated at init.
