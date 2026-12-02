import { Link } from 'react-router-dom';
import { Amount } from '../../components/ui/Amount.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Chip } from '../../components/ui/Chip.jsx';
import { DataTable } from '../../components/ui/DataTable.jsx';
import { InstrumentLogo } from '../../components/ui/InstrumentLogo.jsx';
import { Pagination } from '../../components/ui/Pagination.jsx';
import { PnlCell } from '../../components/ui/PnlCell.jsx';
import { SideBadge } from '../../components/ui/Badges.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { formatNumber, formatPrice } from '../../lib/format.js';
import { formatDateTimeIST } from '../../lib/wallet.js';
import { useTrades, useTradesExport } from '../../hooks/trading/index.js';
import { ClearFiltersButton, PositionFilterBar } from './PositionFilterBar.jsx';

const SIDE_FILTERS = [
  { id: 'all', label: 'All', value: undefined },
  { id: 'buy', label: 'Buy', value: 'BUY' },
  { id: 'sell', label: 'Sell', value: 'SELL' },
];

function InstrumentCell({ trade }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <InstrumentLogo symbol={trade.instrument?.symbol} logoUrl={trade.instrument?.logoUrl} size={32} />
      <span className="min-w-0">
        <span className="block truncate text-body font-medium text-primary">
          {trade.instrument?.name ?? trade.instrument?.symbol}
        </span>
        <span className="block truncate text-caption text-muted">{trade.instrument?.symbol}</span>
      </span>
    </div>
  );
}

export function TradeHistorySection({
  filters,
  onChange,
  onOpenOrder,
  selectedInstrument,
  onInstrumentSelect,
}) {
  const side = filters.side === 'buy' ? 'BUY' : filters.side === 'sell' ? 'SELL' : undefined;
  const query = useTrades({
    side,
    instrumentId: filters.instrumentId,
    from: filters.from,
    to: filters.to,
    page: filters.page ?? 1,
    pageSize: 20,
  });
  const exportMutation = useTradesExport();

  const trades = query.data?.data ?? [];
  const meta = query.data?.meta;
  const pageCount = Math.max(1, Math.ceil((meta?.total ?? 0) / (meta?.pageSize ?? 20)));
  const hasFilters = Boolean(
    filters.side !== 'all' || filters.from || filters.to || filters.instrumentId,
  );

  const columns = [
    {
      key: 'executedAt',
      header: 'Date & time',
      render: (trade) => (
        <span className="inline-flex flex-col text-body-s text-primary">
          <span>{formatDateTimeIST(trade.executedAt)}</span>
          {trade.executedWhileMarketClosed ? (
            <span className="mt-0.5 inline-flex w-fit rounded-pill bg-surface-2 px-2 text-caption text-secondary">
              Market closed
            </span>
          ) : null}
        </span>
      ),
    },
    {
      key: 'instrument',
      header: 'Instrument',
      render: (trade) => <InstrumentCell trade={trade} />,
    },
    { key: 'side', header: 'Side', render: (trade) => <SideBadge side={trade.side} /> },
    {
      key: 'quantity',
      header: 'Qty',
      align: 'right',
      numeric: true,
      render: (trade) => formatNumber(trade.quantity),
    },
    {
      key: 'price',
      header: 'Price',
      align: 'right',
      numeric: true,
      render: (trade) => formatPrice(trade.price, { showCurrency: false }),
    },
    {
      key: 'turnover',
      header: 'Order value',
      align: 'right',
      render: (trade) => <Amount value={trade.turnover} tone="neutral" />,
    },
    {
      key: 'charges',
      header: 'Charges',
      align: 'right',
      render: (trade) => <Amount value={trade.totalCharges} tone="muted" />,
    },
    {
      key: 'netAmount',
      header: 'Net amount',
      align: 'right',
      render: (trade) => <Amount value={trade.netAmount} tone="neutral" />,
    },
    {
      key: 'netPnl',
      header: 'Net P&L',
      align: 'right',
      render: (trade) =>
        trade.side === 'SELL' ? (
          <PnlCell value={trade.netPnl} showPercent={false} />
        ) : (
          <span className="text-muted">—</span>
        ),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {SIDE_FILTERS.map((filter) => (
            <Chip
              key={filter.id}
              selected={(filters.side ?? 'all') === filter.id}
              onClick={() =>
                onChange({ side: filter.id === 'all' ? undefined : filter.id, page: 1 })
              }
            >
              {filter.label}
            </Chip>
          ))}
        </div>

        <Button
          variant="outline"
          size="md"
          disabled={exportMutation.isPending}
          onClick={() =>
            exportMutation.mutate({
              side,
              instrumentId: filters.instrumentId,
              from: filters.from,
              to: filters.to,
            })
          }
        >
          {exportMutation.isPending ? 'Preparing CSV…' : 'Download CSV'}
        </Button>
      </div>

      <PositionFilterBar
        from={filters.from}
        to={filters.to}
        instrumentId={filters.instrumentId}
        selectedInstrument={selectedInstrument}
        onChange={onChange}
        onInstrumentSelect={onInstrumentSelect}
        onClearInstrument={() => onChange({ instrumentId: undefined, page: 1 })}
      />

      {query.isPending ? (
        <div role="status" className="space-y-2">
          <span className="sr-only">Loading trade history…</span>
          {[0, 1, 2, 3].map((row) => (
            <Skeleton key={row} className="h-16 w-full" />
          ))}
        </div>
      ) : null}

      {query.isError ? (
        <div role="alert" className="rounded-lg border border-default bg-surface p-5">
          <p className="text-body text-secondary">Your trade history could not be loaded.</p>
          <Button variant="outline" size="sm" className="mt-3" onClick={() => query.refetch()}>
            Retry
          </Button>
        </div>
      ) : null}

      {!query.isPending && !query.isError && trades.length === 0 ? (
        <div className="rounded-lg border border-default bg-surface px-5 py-10 text-center">
          <p className="text-body text-secondary">
            {hasFilters
              ? 'No trades match your filters.'
              : 'No trades yet. Executed orders appear here.'}
          </p>
          {hasFilters ? (
            <div className="mt-3 flex justify-center">
              <ClearFiltersButton
                onClick={() =>
                  onChange({
                    side: undefined,
                    instrumentId: undefined,
                    from: undefined,
                    to: undefined,
                    page: undefined,
                  })
                }
              />
            </div>
          ) : (
            <Link to="/explore" className="mt-3 inline-block">
              <Button variant="primary" size="sm">
                Explore stocks
              </Button>
            </Link>
          )}
        </div>
      ) : null}

      {!query.isPending && !query.isError && trades.length > 0 ? (
        <>
          <div className="hidden md:block">
            <DataTable
              columns={columns}
              rows={trades}
              caption="Trade history"
              dashedHeader
              onRowClick={(trade) => onOpenOrder?.(trade)}
            />
          </div>

          <ul className="divide-y divide-divider rounded-lg border border-default bg-surface md:hidden">
            {trades.map((trade) => (
              <li key={trade.id}>
                <button
                  type="button"
                  onClick={() => onOpenOrder?.(trade)}
                  className="flex w-full flex-col gap-1 px-4 py-3 text-left hover:bg-hover"
                >
                  <span className="flex items-center justify-between gap-3">
                    <span className="min-w-0 truncate text-body font-medium text-primary">
                      {trade.instrument?.symbol}
                    </span>
                    {trade.side === 'SELL' ? (
                      <PnlCell value={trade.netPnl} showPercent={false} />
                    ) : (
                      <span className="text-caption text-muted">
                        {formatNumber(trade.quantity)} qty
                      </span>
                    )}
                  </span>
                  <span className="flex items-center justify-between gap-3 text-caption text-secondary">
                    <span>{formatDateTimeIST(trade.executedAt)}</span>
                    <SideBadge side={trade.side} />
                  </span>
                  {trade.executedWhileMarketClosed ? (
                    <span className="text-caption text-muted">Market closed</span>
                  ) : null}
                </button>
              </li>
            ))}
          </ul>

          <Pagination
            page={meta?.page ?? 1}
            pageCount={pageCount}
            onPageChange={(page) => onChange({ page })}
          />
        </>
      ) : null}
    </div>
  );
}
