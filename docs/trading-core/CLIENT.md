# trading-core CLIENT — Integrated Trading & Market UI

The integrated market, wallet, charges, portfolio, trading, and watchlist UI lives under
`frontend/src/features/trading-core/`. It is mounted inside OLD's existing `ProtectedRoute` +
`AppShell`; OLD's pages, authentication, admin console, and styles remain untouched.

## 1. Folder map

```text
frontend/src/features/trading-core/
├── MarketLayout.jsx              # .tc-root shell, scrollable tablist, BalanceChip, ticker, search, portals
├── config/
│   ├── market.js                 # ranges, labels, data notice
│   └── tradingCoreNav.js         # module-filtered sub-nav tabs & active path mapping
├── adapters/                     # useAuth, useTheme (OLD store/theme -> trading-core contract)
├── providers/                    # ToastProvider (in #tc-portal-root), ValueVisibilityProvider
├── api/                          # market.js, wallet.js, charges.js, trading.js, watchlists.js
├── hooks/
│   ├── market/*                  # status, indices, search, movers, sectors, screener, chart, quotes
│   ├── wallet/*                  # useWallet, useWalletTransactions, keys
│   ├── charges/*                 # useChargeSchedule, useChargeEstimate, keys
│   ├── trading/*                 # holdings, orders, orderPreview, orderMutations, positions, trades, sparklines, config, invalidateAfterTrade
│   ├── watchlist/*               # watchlists, items, membership, optimistic mutations, name/errors/limits
│   ├── useModules.js             # GET /api/trading-core/modules feature gating
│   ├── usePortfolioSummary.js    # adapter contract for right-rail investments card
│   └── useDebouncedValue.js / useDocumentTitle.js / useMediaQuery.js / useValueFlash.js
├── lib/                          # apiClient shim (+ post/put/patch/delete/getBlob/downloadBlob), decimal, format, trading, wallet, donut, holdingPeriod, dateRange, relativeTime, formErrors, numberInput, withQuery
├── components/
│   ├── ui/                       # Button, Card, DataTable, Input, Modal, Sheet, NumberInputs, Amount, Badges, PnlCell, MetricCard, Sparkline, Pagination, ValueVisibilityToggle, icons
│   ├── charts/                   # useLightweightChart.js, DonutChart.jsx
│   ├── layout/TcPortalRoot.jsx
│   ├── market/                   # IndexTickerStrip, StockCard, MoversTable, SectorTable, PriceChart, MarketStatusCard, BalanceChip, BalanceFooter, ChargeBreakdown, InvestmentsSummaryCard, ProductsToolsList
│   └── search/                   # GlobalSearch, SearchProvider
├── features/
│   ├── instrument/               # InstrumentHeader (+ AddToWatchlistButton), InstrumentDetail (+ TradeColumn), KeyStatsCard, AboutCard
│   ├── wallet/                   # WalletSummaryCard, TransactionsSection
│   ├── charges/                  # CurrentChargesCard, ChargeCalculator, InstrumentCombobox, describeRule, chargeExplanations
│   ├── holdings/                 # PortfolioSummaryCard, HoldingsTable
│   ├── trading/                  # TradePanel, OrderReviewDialog, TradeColumn, TradeSheet, RadioPills, InstrumentCards (YourPositionCard, InstrumentOpenOrders)
│   ├── orders/                   # OpenOrdersSection, OrderHistorySection, OrderDetailSheet
│   ├── positions/                # PositionsSummaryStrip, OpenPositionsSection, ClosedPositionsSection, TradeHistorySection, PositionDetailSheet, PositionFilterBar
│   └── watchlist/                # AddToWatchlistButton, WatchlistTable, WatchlistNameDialog
├── pages/                        # Explore, Stocks, Instrument, IndexDetail, Holdings, PortfolioAnalysis, Positions, Orders, Watchlist, Wallet, Charges
└── styles/                       # trading-core.css, trading-core-base.css, trading-core-tokens.css
```

## 2. Scoping strategy & Portals

- **Tailwind 3.4, preflight off, scoped with `important: '.tc-root'`** so every generated utility is
  emitted as `.tc-root .utility`. `content` is scoped to `src/features/trading-core/**`.
- `trading-core.css` is imported **only** by `MarketLayout.jsx`, keeping OLD's main stylesheet clean
  (`index-*.css` remains `67.09 kB`; trading utilities emit only in lazy `MarketLayout-*.css`).
- **Portals:** `GlobalSearch`, `ToastProvider`, `Modal`, and `Sheet` portal via `useTcPortalRoot()`
  into `#tc-portal-root`, which sits inside `.tc-root[data-trading-core]` so scoped utilities and
  chart/series tokens apply uniformly inside dialogs, sheets, and toasts.
- **Chart Series Tokens:** `--color-chart-series-1..8` in `trading-core-tokens.css` (mapped to
  Tailwind `chart.1..8`) power `DonutChart` and `PortfolioAnalysis` charge bars in both themes.

## 3. Shims & Adapters

| Shim / Adapter | Contract |
|---|---|
| `lib/apiClient.js` | Cookie session (`credentials: 'include'`), `X-CSRF-Token` on unsafe methods (`POST`, `PUT`, `PATCH`, `DELETE`), OLD `ApiError` normalization, `getBlob` (reads `Content-Disposition` and `X-Export-Truncated`), and `downloadBlob`. |
| `adapters/useAuth.js` | Reads OLD's Zustand `useAuthStore` without mutation. |
| `adapters/useTheme.js` | Observes `data-theme` on `<html>` (`light`/`dark`). |
| `lib/formErrors.js` | Normalizes both OLD's `{ fields: { ... } }` envelope and array validation details. |
| `hooks/useModules.js` | Fetches `GET /api/trading-core/modules` to hide tabs/widgets for disabled modules; defaults safely while pending. |

## 4. Routes and Navigation

All 11 trading-core routes mount lazily under OLD's `ProtectedRoute` + `AppShell` + `MarketLayout`:

| Path | Page | Active tab in `MarketLayout` |
|---|---|---|
| `/explore` | `Explore` | Explore |
| `/stocks` | `Stocks` | All Stocks |
| `/stocks/:exchange/:symbol` | `Instrument` | — |
| `/indices/:symbol` | `IndexDetail` | — |
| `/holdings` | `Holdings` | Holdings |
| `/portfolio/analysis` | `PortfolioAnalysis` | Holdings |
| `/positions` | `Positions` | Positions |
| `/orders` | `Orders` | Orders |
| `/watchlist` | `Watchlist` | Watchlist |
| `/wallet` | `Wallet` | Virtual Funds |
| `/charges` | `Charges` | Charges |

- `GlobalHeader.tsx` keeps the single **Markets → `/explore`** entry and marks it active across all
  11 trading-core paths.
- `MarketLayout` provides a horizontal scrollable keyboard-accessible `role="tablist"`
  (`ArrowLeft`/`ArrowRight`/`Home`/`End`), filtered by `useModules()`, plus `BalanceChip` (linking to
  `/wallet` and respecting `ValueVisibilityContext`).
- On `< 768px` viewports, `TradeColumn` renders a sticky bottom Buy/Sell bar anchored at `bottom-0`
  with `env(safe-area-inset-bottom)` padding (matching OLD's header-only shell).

## 5. Testing & Build Verification

```bash
cd frontend
npx tsc -b --force
npx vitest run
npm run build
```

- **Tests:** 51 Vitest files / 323 tests covering shims (`apiClient`, `getBlob`, CSRF, `useModules`,
  `ToastProvider`), decimal/money/trading/wallet/donut/rule helpers, UI primitives (`Amount`,
  `NumberInputs`, `PriceDelta`, `DonutChart`), market widgets (`ChargeBreakdown`,
  `InvestmentsSummaryCard`, `ProductsToolsList`), trading flows (`TradePanel`, `TradeColumn`,
  `InstrumentCards`), watchlist (`AddToWatchlistButton`, `useWatchlistMutations`), all pages
  (`Explore`, `Stocks`, `InstrumentDetail`, `Holdings`, `PortfolioAnalysis`, `Orders`, `Positions`,
  `Wallet`, `Charges`, `Watchlist`), `MarketLayout`, `routing` (11 routes), and CSS `.tc-root`
  isolation (`styleIsolation.test.js`).
- **ESLint:** OLD's root ESLint 10 config crashes on pre-existing files; `src/features/trading-core`
  is verified independently with `/tmp/tc-eslint/eslint.config.mjs` (0 errors).
