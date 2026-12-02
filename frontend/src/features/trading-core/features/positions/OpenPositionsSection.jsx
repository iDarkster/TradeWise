import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Amount } from '../../components/ui/Amount.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Card } from '../../components/ui/Card.jsx';
import { DataTable } from '../../components/ui/DataTable.jsx';
import { InstrumentLogo } from '../../components/ui/InstrumentLogo.jsx';
import { PriceDelta } from '../../components/ui/PriceDelta.jsx';
import { PnlCell } from '../../components/ui/PnlCell.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { StockCard } from '../../components/market/StockCard.jsx';
import { TradeSheet } from '../trading/TradeColumn.jsx';
import { cn } from '../../lib/cn.js';
import { compareDecimal, percentOf } from '../../lib/decimal.js';
import { formatNumber, formatPrice } from '../../lib/format.js';
import { formatHoldingPeriod } from '../../lib/holdingPeriod.js';
import { formatDateTimeIST } from '../../lib/wallet.js';
import { useValueFlash } from '../../hooks/useValueFlash.js';
import { useQuotes, useMovers } from '../../hooks/market/index.js';
import { usePositions } from '../../hooks/trading/index.js';

function compareNullableMoney(a, b) {
  if (a === null || a === undefined) return b === null || b === undefined ? 0 : 1;
  if (b === null || b === undefined) return -1;
  return compareDecimal(a, b) ?? 0;
}

const SORTERS = {
  instrument: (a, b) => a.instrument?.symbol.localeCompare(b.instrument?.symbol ?? ''),
  quantity: (a, b) => a.remainingQuantity - b.remainingQuantity,
  avgPrice: (a, b) => compareNullableMoney(a.avgPrice, b.avgPrice),
  invested: (a, b) => compareNullableMoney(a.investedAmount, b.investedAmount),
  unrealized: (a, b) => compareNullableMoney(a.unrealizedPnl, b.unrealizedPnl),
  realized: (a, b) => compareNullableMoney(a.realizedPnl, b.realizedPnl),
  openedAt: (a, b) => new Date(a.openedAt).getTime() - new Date(b.openedAt).getTime(),
};

function InstrumentCell({ position }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <InstrumentLogo symbol={position.instrument?.symbol} logoUrl={position.instrument?.logoUrl} size={32} />
      <span className="min-w-0">
        <span className="block truncate text-body font-medium text-primary">
          {position.instrument?.name ?? position.instrument?.symbol}
        </span>
        <span className="block truncate text-caption text-muted">
          {position.instrument?.symbol} · {position.instrument?.exchange}
        </span>
      </span>
    </div>
  );
}

function CurrentPriceCell({ quote }) {
  const flash = useValueFlash(quote?.price);
  if (!quote || quote.price === null) {
    return <span className="text-muted">—</span>;
  }
  return (
    <div className="flex flex-col items-end gap-0.5">
      <span className={cn('tabular-nums text-primary transition-colors', flash)}>
        {formatPrice(quote.price, { showCurrency: false })}
      </span>
      <PriceDelta value={quote.change} changePercent={quote.changePercent} />
    </div>
  );
}

function OpenEmptyState() {
  const gainers = useMovers('gainers', 5);
  const items = gainers.data ?? [];

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-default bg-surface px-6 py-10">
        <div className="flex flex-col items-center text-center">
          <svg
            aria-hidden="true"
            viewBox="0 0 300 200"
            className="mb-4 h-[200px] w-full max-w-[300px] text-divider"
          >
            <rect x="20" y="150" width="260" height="2" rx="1" className="fill-current" />
            <rect x="56" y="104" width="28" height="46" rx="4" className="fill-surface-2" />
            <rect x="100" y="80" width="28" height="70" rx="4" className="fill-surface-2" />
            <rect x="144" y="96" width="28" height="54" rx="4" className="fill-surface-2" />
            <rect x="188" y="44" width="28" height="106" rx="4" className="fill-surface-2" />
            <path
              d="M50 120 L100 92 L144 104 L196 52 L238 66"
              fill="none"
              stroke="currentColor"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <h2 className="text-h2 text-primary">No open positions</h2>
          <p className="mt-1 max-w-md text-body text-secondary">
            Positions you open by buying stocks will appear here.
          </p>
          <Link to="/explore" className="mt-4">
            <Button variant="primary">Explore stocks</Button>
          </Link>
        </div>
      </div>

      <section aria-label="Top gainers today" className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-h4 text-primary">Top gainers today</h3>
          <Link
            to="/stocks?sort=changePercent&order=desc"
            className="text-body-s font-medium text-link-alt hover:underline"
          >
            See more
          </Link>
        </div>

        {gainers.isPending ? (
          <div role="status" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <span className="sr-only">Loading top gainers…</span>
            {[0, 1, 2, 3, 4].map((item) => (
              <Skeleton key={item} className="h-[155px] w-full" rounded="rounded-lg" />
            ))}
          </div>
        ) : null}

        {gainers.isError ? (
          <Card className="text-body text-secondary">
            Top gainers could not be loaded.
            <Button variant="outline" size="sm" className="ml-3" onClick={() => gainers.refetch()}>
              Retry
            </Button>
          </Card>
        ) : null}

        {!gainers.isPending && !gainers.isError ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {items.map((item) => (
              <StockCard key={item.instrumentId ?? item.symbol} item={item} />
            ))}
          </div>
        ) : null}
      </section>
    </div>
  );
}

/** Open positions: one batched quote request, client sort and row actions. */
export function OpenPositionsSection({ onOpenPosition }) {
  const query = usePositions({ status: 'open', pageSize: 50, sort: 'openedAt', order: 'desc' });
  const positions = useMemo(() => query.data?.data ?? [], [query.data]);

  const quotes = useQuotes(positions.map((position) => position.instrument.id));
  const quoteMap = useMemo(
    () => new Map((quotes.data ?? []).map((quote) => [quote.instrumentId, quote])),
    [quotes.data],
  );

  const [sort, setSort] = useState({ key: 'openedAt', direction: 'desc' });
  const [trade, setTrade] = useState(null);

  const rows = useMemo(() => {
    if (!sort) return positions;
    const comparator = SORTERS[sort.key];
    if (!comparator) return positions;
    const direction = sort.direction === 'asc' ? 1 : -1;
    return [...positions].sort((a, b) => {
      if (sort.key === 'currentPrice') {
        return (
          compareNullableMoney(
            quoteMap.get(a.instrument.id)?.price ?? null,
            quoteMap.get(b.instrument.id)?.price ?? null,
          ) * direction
        );
      }
      return comparator(a, b) * direction;
    });
  }, [positions, sort, quoteMap]);

  function openTrade(position, side) {
    setTrade({ position, side });
  }

  if (query.isPending) {
    return (
      <div role="status" className="space-y-2">
        <span className="sr-only">Loading open positions…</span>
        {[0, 1, 2].map((row) => (
          <Skeleton key={row} className="h-16 w-full" />
        ))}
      </div>
    );
  }

  if (query.isError) {
    return (
      <div role="alert" className="rounded-lg border border-default bg-surface p-5">
        <p className="text-body text-secondary">Your open positions could not be loaded.</p>
        <Button variant="outline" size="sm" className="mt-3" onClick={() => query.refetch()}>
          Retry
        </Button>
      </div>
    );
  }

  if (positions.length === 0) return <OpenEmptyState />;

  const columns = [
    {
      key: 'instrument',
      header: 'Instrument',
      sortable: true,
      render: (position) => <InstrumentCell position={position} />,
    },
    {
      key: 'quantity',
      header: 'Quantity',
      align: 'right',
      numeric: true,
      sortable: true,
      render: (position) => (
        <span className="inline-flex flex-col items-end">
          <span>{formatNumber(position.remainingQuantity)}</span>
          {position.soldQuantity > 0 ? (
            <span className="text-caption text-muted">
              bought {formatNumber(position.boughtQuantity)} · sold{' '}
              {formatNumber(position.soldQuantity)}
            </span>
          ) : null}
        </span>
      ),
    },
    {
      key: 'avgPrice',
      header: 'Avg price',
      align: 'right',
      numeric: true,
      sortable: true,
      render: (position) =>
        position.avgPrice ? formatPrice(position.avgPrice, { showCurrency: false }) : '—',
    },
    {
      key: 'invested',
      header: 'Invested',
      align: 'right',
      sortable: true,
      render: (position) => <Amount value={position.investedAmount} tone="neutral" />,
    },
    {
      key: 'currentPrice',
      header: 'Current price',
      align: 'right',
      numeric: true,
      sortable: true,
      render: (position) => <CurrentPriceCell quote={quoteMap.get(position.instrument.id)} />,
    },
    {
      key: 'unrealized',
      header: 'Unrealised P&L',
      align: 'right',
      sortable: true,
      render: (position) => (
        <PnlCell
          value={position.unrealizedPnl}
          percent={percentOf(position.unrealizedPnl, position.investedAmount)}
        />
      ),
    },
    {
      key: 'realized',
      header: 'Realised so far',
      align: 'right',
      sortable: true,
      render: (position) =>
        position.soldQuantity > 0 ? (
          <PnlCell value={position.realizedPnl} showPercent={false} />
        ) : (
          <span className="text-muted">—</span>
        ),
    },
    {
      key: 'openedAt',
      header: 'Opened',
      sortable: true,
      render: (position) => (
        <span className="text-body-s text-secondary" title={formatDateTimeIST(position.openedAt)}>
          {formatHoldingPeriod(position.holdingDays)}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (position) => (
        <span className="inline-flex gap-2">
          <Button variant="outline" size="sm" onClick={() => openTrade(position, 'BUY')}>
            Buy more
          </Button>
          <Button variant="outline" size="sm" onClick={() => openTrade(position, 'SELL')}>
            Sell
          </Button>
        </span>
      ),
    },
  ];

  return (
    <>
      <div className="hidden md:block">
        <DataTable
          columns={columns}
          rows={rows}
          caption="Open positions"
          dashedHeader
          sort={sort}
          onSortChange={setSort}
          onRowClick={onOpenPosition}
        />
      </div>

      <ul className="divide-y divide-divider rounded-lg border border-default bg-surface md:hidden">
        {rows.map((position) => {
          const quote = quoteMap.get(position.instrument.id);
          return (
            <li key={position.id}>
              <button
                type="button"
                onClick={() => onOpenPosition?.(position)}
                className="flex w-full flex-col gap-1 px-4 py-3 text-left hover:bg-hover"
              >
                <span className="flex items-center justify-between gap-3">
                  <span className="min-w-0 truncate text-body font-medium text-primary">
                    {position.instrument?.symbol}
                  </span>
                  <PnlCell
                    value={position.unrealizedPnl}
                    percent={percentOf(position.unrealizedPnl, position.investedAmount)}
                  />
                </span>
                <span className="flex items-center justify-between gap-3 text-caption text-secondary">
                  <span>
                    {formatNumber(position.remainingQuantity)} shares · Avg{' '}
                    {formatPrice(position.avgPrice, { showCurrency: false })}
                  </span>
                  <span>
                    {quote?.price
                      ? formatPrice(quote.price, { showCurrency: false })
                      : formatPrice(position.avgPrice, { showCurrency: false })}
                  </span>
                </span>
              </button>
              <div className="flex gap-2 px-4 pb-3">
                <Button variant="outline" size="sm" onClick={() => openTrade(position, 'BUY')}>
                  Buy more
                </Button>
                <Button variant="outline" size="sm" onClick={() => openTrade(position, 'SELL')}>
                  Sell
                </Button>
              </div>
            </li>
          );
        })}
      </ul>

      <TradeSheet
        open={Boolean(trade)}
        onClose={() => setTrade(null)}
        initialSide={trade?.side ?? 'BUY'}
        instrument={
          trade
            ? {
                ...trade.position.instrument,
                instrumentType: 'equity',
                isTradable: true,
                quote: quoteMap.get(trade.position.instrument.id) ?? null,
              }
            : null
        }
      />
    </>
  );
}
