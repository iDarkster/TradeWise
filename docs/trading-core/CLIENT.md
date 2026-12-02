# trading-core CLIENT — market screens (phase M3-client)

The market UI lives under `frontend/src/features/trading-core/`. It is mounted
inside OLD's existing shell and protected-route wrapper; OLD's pages,
authentication, admin panel and styles are untouched.

## 1. Folder map

```
frontend/src/features/trading-core/
├── MarketLayout.jsx              # .tc-root shell, tabs, ticker, search, portal root
├── adapters/                     # useAuth, useTheme (OLD store/theme -> NEW contract)
├── api/market.js                 # market API calls (NEW, verbatim)
├── config/market.js              # ranges, labels, data notice
├── hooks/market/*                # status/indices/search/movers/sectors/screener/chart
├── hooks/                        # useValueFlash, useDebouncedValue, useDocumentTitle
├── lib/                          # apiClient shim, format, chartTime, instrumentPath, decimal, ...
├── components/
│   ├── ui/                       # ported primitives (Button, Card, DataTable, ...)
│   ├── market/                   # IndexTickerStrip, StockCard, MoversTable, SectorTable,
│   │                             # PriceChart, MarketStatusCard, MarketRightColumnSlot
│   ├── charts/useLightweightChart.js
│   ├── layout/TcPortalRoot.jsx
│   └── search/                   # GlobalSearch, SearchProvider, overlay context
├── features/instrument/          # InstrumentHeader/Detail, KeyStatsCard, AboutCard
├── pages/                        # Explore, Stocks, Instrument, IndexDetail
└── styles/                       # trading-core.css, -base.css, -tokens.css
```

## 2. Scoping strategy

- **Tailwind 3.4, preflight off, scoped with `important: '.tc-root'`** so every
  generated utility is emitted as `.tc-root .utility` (or `!important` where
  Tailwind needs it). `content` is limited to `src/features/trading-core/**`.
  The `container` core plugin is disabled because it emits an unprefixed rule.
- `trading-core.css` contains only `@tailwind components; @tailwind utilities;`
  and the module keyframes/`.flash-*`/`.skeleton` classes (all rooted at
  `.tc-root`). It is imported **only** by `MarketLayout`, so Vite emits it in
  the lazy `MarketLayout-*.css` chunk, never in OLD's main CSS.
- `trading-core-base.css` is a mini-reset, every selector rooted at `.tc-root`
  (box-sizing, margins, `font: inherit` for controls, `display:block` media,
  table collapse, link colour, focus ring).
- Portals (search overlay) render into `#tc-portal-root`, which also carries
  `.tc-root`, so utilities apply inside the portal.

### Token policy

OLD wins for names it already defines. `trading-core-tokens.css` only adds
aliases (NEW name → OLD variable) plus one NEW-only token.

| NEW name | OLD name / value |
|---|---|
| `--color-btn-primary-bg` | `--color-brand-primary` |
| `--color-text-on-avatar` | `--color-text-on-accent` |
| `--color-btn-secondary-border` | `--color-border-hover` |
| `--color-btn-tint-bg` | `--color-success-bg` |
| `--color-btn-tint-text` | `--color-success-text` |
| `--color-input-bg` | `--color-bg-surface` |
| `--color-input-border` | `--color-border-default` |
| `--color-state-selected-pill` | NEW-only: `#eeeff2` light / `#26282c` dark |

Shared names where OLD's value is kept (documented visual deviation from NEW):

| Token | OLD | NEW |
|---|---|---|
| `--color-text-secondary` | `#6B6E7A` | `#686B76` |
| `--color-text-muted` | `#6B6E7A` | `#6A6D78` |
| `--color-danger` | `#EB4B3C` | `#C93A2D` |
| `--color-danger-text` | `#C93A2D` | `#B83227` |
| `--color-link-alt` | `#5367FF` | `#4A5CF0` |

## 3. Shims

| Shim | Contract |
|---|---|
| `lib/apiClient.js` (`api.get` / `api.getEnvelope`) | Same fetch as OLD: session cookie, base URL `VITE_API_BASE_URL`, `X-CSRF-Token` on POST/PUT/PATCH/DELETE from OLD's in-memory token, OLD `ApiError` (`{status, code, message, details}`). `getEnvelope` keeps `{success,data,meta}`; `get` returns `data`. No second HTTP stack, no refresh flow (OLD has none). |
| `adapters/useAuth.js` | `{user:{id,fullName,email,role:'user'|'admin'}, status:'loading'|'authenticated'|'unauthenticated'}` from OLD's zustand store. Read-only. |
| `adapters/useTheme.js` | `{theme:'light'|'dark'}` from OLD's ThemeProvider; `subscribeToTheme` observes `data-theme` on `<html>` (OLD's mechanism; the chart hook observes the same attribute). |
| React Query | Reuses OLD's single `QueryClientProvider`; per-hook options unchanged. |

No toast shim: the in-scope market screens do not emit toasts (OLD has no toast
system).

## 4. Routes and navigation

Added inside OLD's `ProtectedRoute` + `AppShell`, lazy-loaded:

- `/explore` → `Explore`
- `/stocks` → `Stocks` (URL-synced screener)
- `/stocks/:exchange/:symbol` → `Instrument`
- `/indices/:symbol` → `IndexDetail` (hides About/trade areas)

One additive nav link **Markets → /explore** in `GlobalHeader`, active for
`/explore`, `/stocks*`, `/indices*`.

## 5. Behaviour parity

- Polling: 30 s while the market is open, 5 min closed, never in a hidden tab
  (`refetchIntervalInBackground: false`); status 15 s/30 s stale windows.
- Delayed-data badges, as-of captions, market-state labels, `meta.dataNotice`.
- Decimal strings only; no float arithmetic for money.
- Screener: URL is the source of truth; 3-state sorting; 300 ms debounce;
  server-side paging; "Clear filters".
- Per-section error isolation on Explore; 404/error states on detail.
- Chart: IST conversion (`chartTime`), dashed previous-close line only on 1D,
  line/candles toggle, nine ranges, `keepPreviousData`, theme re-apply through
  the `data-theme` observer, disposal + StrictMode-safe single chart.

## 6. Testing

```
cd frontend && npx vitest run                 # all frontend tests
cd frontend && npx vitest run src/features/trading-core
```

Ported: format, chartTime, website sanitizer, recent searches, plus new tests
for the API/auth/theme shims, polling, PriceDelta/InstrumentLogo/DataTable/
Pagination, MarketLayout scope + portal root + Ctrl/⌘+K lifecycle, routing under
the protected wrapper, and a style-isolation test that regenerates the Tailwind
utilities and fails if any selector is not rooted at `.tc-root`.

## 7. Dev setup

```
# backend (market runtime only)
cd backend
TRADING_CORE_MODULES=market MARKET_DATA_PROVIDER=yahoo ENABLE_SCHEDULER=true npm run dev
npm run market:seed        # once; 53 instruments

# frontend
cd frontend && npm run dev  # http://localhost:5173
```

Requires the seeded dev accounts or any account; market routes are protected.
`VITE_API_BASE_URL` defaults to `http://localhost:5001`.

## 8. Known limitations

- OLD's ESLint gate crashes at baseline (ESLint 10 / `@eslint/js`); it is not
  fixed here. New module files were linted with a standalone config (0 errors).
- OLD's `GlobalHeader` nav overflows horizontally at 375 px on every page
  (including `/`) — pre-existing, not introduced by this module.
- The frontend test act() warnings come from OLD's `AppShell` auth init.

## 9. How to verify

1. Start backend + frontend; log in.
2. `/explore`: ticker, most active, movers, sectors, Market status card.
3. `/stocks`: sort by price, type a query, pick a sector, paginate; URL updates.
4. `/stocks/NSE/RELIANCE`: 1D dashed prev-close, 1Y, candles.
5. Ctrl/⌘+K: type `reli`, arrows/Enter/Esc; `M&M` result opens
   `/stocks/NSE/M%26M`.
6. Toggle theme via the profile menu; all market surfaces follow.
