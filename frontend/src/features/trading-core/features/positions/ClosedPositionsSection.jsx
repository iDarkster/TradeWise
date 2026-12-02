import { Link } from 'react-router-dom';
import { Amount } from '../../components/ui/Amount.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { DataTable } from '../../components/ui/DataTable.jsx';
import { InstrumentLogo } from '../../components/ui/InstrumentLogo.jsx';
import { Pagination } from '../../components/ui/Pagination.jsx';
import { PnlCell, PercentValue } from '../../components/ui/PnlCell.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { addDecimal } from '../../lib/decimal.js';
import { formatNumber } from '../../lib/format.js';
import { formatHoldingPeriod } from '../../lib/holdingPeriod.js';
import { usePositions } from '../../hooks/trading/index.js';
import { ClearFiltersButton, PositionFilterBar } from './PositionFilterBar.jsx';

const SHORT_DATE = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata',
  day: '2-digit',
  month: 'short',
});

function shortDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : SHORT_DATE.format(date);
}

const SORT_OPTIONS = [
  { value: 'closedAt', label: 'Closed date' },
  { value: 'realizedPnl', label: 'Net P&L' },
  { value: 'holdingDays', label: 'Holding period' },
];

function InstrumentCell({ position }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <InstrumentLogo symbol={position.instrument?.symbol} logoUrl={position.instrument?.logoUrl} size={32} />
      <span className="min-w-0">
        <span className="block truncate text-body font-medium text-primary">
          {position.instrument?.name ?? position.instrument?.symbol}
        </span>
        <span className="block truncate text-caption text-muted">
          {position.instrument?.symbol}
        </span>
      </span>
    </div>
  );
}

export function ClosedPositionsSection({
  filters,
  onChange,
  onOpenPosition,
  selectedInstrument,
  onInstrumentSelect,
}) {
  const sort = filters.sort ?? 'closedAt';
  const query = usePositions({
    status: 'closed',
    from: filters.from,
    to: filters.to,
    instrumentId: filters.instrumentId,
    sort,
    order: 'desc',
    page: filters.page ?? 1,
    pageSize: 20,
  });

  const positions = query.data?.data ?? [];
  const meta = query.data?.meta;
  const pageCount = Math.max(1, Math.ceil((meta?.total ?? 0) / (meta?.pageSize ?? 20)));
  const hasFilters = Boolean(filters.from || filters.to || filters.instrumentId);

  const columns = [
    {
      key: 'instrument',
      header: 'Instrument',
      render: (position) => <InstrumentCell position={position} />,
    },
    {
      key: 'period',
      header: 'Period',
      render: (position) => (
        <span className="inline-flex flex-col text-body-s text-primary">
          <span>
            {shortDate(position.openedAt)} → {shortDate(position.closedAt)}
          </span>
          <span className="text-caption text-muted">
            {formatHoldingPeriod(position.holdingDays)}
          </span>
        </span>
      ),
    },
    {
      key: 'quantity',
      header: 'Qty',
      align: 'right',
      numeric: true,
      render: (position) => formatNumber(position.boughtQuantity),
    },
    {
      key: 'buyValue',
      header: 'Buy value',
      align: 'right',
      render: (position) => <Amount value={position.buyValue} tone="neutral" />,
    },
    {
      key: 'sellValue',
      header: 'Sell value',
      align: 'right',
      render: (position) => <Amount value={position.sellValue} tone="neutral" />,
    },
    {
      key: 'charges',
      header: 'Charges',
      align: 'right',
      render: (position) => (
        <Amount value={addDecimal(position.buyCharges, position.sellCharges)} tone="muted" />
      ),
    },
    {
      key: 'netPnl',
      header: 'Net P&L',
      align: 'right',
      render: (position) => <PnlCell value={position.realizedPnl} showPercent={false} />,
    },
    {
      key: 'returnPercent',
      header: 'Return %',
      align: 'right',
      render: (position) => <PercentValue value={position.returnPercent} />,
    },
  ];

  return (
    <div className="space-y-5">
      <PositionFilterBar
        from={filters.from}
        to={filters.to}
        instrumentId={filters.instrumentId}
        selectedInstrument={selectedInstrument}
        onChange={onChange}
        onInstrumentSelect={onInstrumentSelect}
        onClearInstrument={() => onChange({ instrumentId: undefined, page: 1 })}
      >
        <label className="flex flex-col gap-1.5">
          <span className="text-body-s font-medium text-primary">Sort by</span>
          <select
            value={sort}
            onChange={(event) => onChange({ sort: event.target.value, page: 1 })}
            className="h-10 rounded-sm border border-input-border bg-input-bg px-3 text-body text-primary"
          >
            {SORT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      </PositionFilterBar>

      {query.isPending ? (
        <div role="status" className="space-y-2">
          <span className="sr-only">Loading closed positions…</span>
          {[0, 1, 2, 3].map((row) => (
            <Skeleton key={row} className="h-16 w-full" />
          ))}
        </div>
      ) : null}

      {query.isError ? (
        <div role="alert" className="rounded-lg border border-default bg-surface p-5">
          <p className="text-body text-secondary">Your closed positions could not be loaded.</p>
          <Button variant="outline" size="sm" className="mt-3" onClick={() => query.refetch()}>
            Retry
          </Button>
        </div>
      ) : null}

      {!query.isPending && !query.isError && positions.length === 0 ? (
        <div className="rounded-lg border border-default bg-surface px-5 py-10 text-center">
          <p className="text-body text-secondary">
            {hasFilters
              ? 'No closed positions match your filters.'
              : 'No closed positions yet. A position closes when you sell all its shares.'}
          </p>
          {hasFilters ? (
            <div className="mt-3 flex justify-center">
              <ClearFiltersButton
                onClick={() =>
                  onChange({
                    from: undefined,
                    to: undefined,
                    instrumentId: undefined,
                    sort: undefined,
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

      {!query.isPending && !query.isError && positions.length > 0 ? (
        <>
          <div className="hidden md:block">
            <DataTable
              columns={columns}
              rows={positions}
              caption="Closed positions"
              dashedHeader
              onRowClick={onOpenPosition}
            />
          </div>

          <ul className="divide-y divide-divider rounded-lg border border-default bg-surface md:hidden">
            {positions.map((position) => (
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
                    <PnlCell value={position.realizedPnl} showPercent={false} />
                  </span>
                  <span className="flex items-center justify-between gap-3 text-caption text-secondary">
                    <span>
                      {shortDate(position.openedAt)} → {shortDate(position.closedAt)}
                    </span>
                    <PercentValue value={position.returnPercent} />
                  </span>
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
