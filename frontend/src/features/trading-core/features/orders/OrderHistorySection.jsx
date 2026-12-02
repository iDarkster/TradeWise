import { Link } from 'react-router-dom';
import { Amount } from '../../components/ui/Amount.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Chip } from '../../components/ui/Chip.jsx';
import { DataTable } from '../../components/ui/DataTable.jsx';
import { Input } from '../../components/ui/Input.jsx';
import { InstrumentLogo } from '../../components/ui/InstrumentLogo.jsx';
import { Pagination } from '../../components/ui/Pagination.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { StatusBadge } from '../../components/ui/Badges.jsx';
import { formatNumber, formatPrice } from '../../lib/format.js';
import { orderReasonLabel, orderTypeLabel } from '../../lib/trading.js';
import { formatDateTimeIST } from '../../lib/wallet.js';
import { useOrders } from '../../hooks/trading/index.js';

const STATUS_FILTERS = [
  { id: 'all', label: 'All', statuses: ['EXECUTED', 'CANCELLED', 'REJECTED'] },
  { id: 'executed', label: 'Executed', statuses: ['EXECUTED'] },
  { id: 'cancelled', label: 'Cancelled', statuses: ['CANCELLED'] },
  { id: 'rejected', label: 'Rejected', statuses: ['REJECTED'] },
];

const SIDE_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'buy', label: 'Buy' },
  { id: 'sell', label: 'Sell' },
];

function isoDate(date) {
  return date.toISOString().slice(0, 10);
}

function fiveYearsAgo() {
  const date = new Date();
  date.setFullYear(date.getFullYear() - 5);
  return isoDate(date);
}

function InstrumentCell({ order }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <InstrumentLogo symbol={order.instrument?.symbol} logoUrl={order.instrument?.logoUrl} size={32} />
      <span className="min-w-0">
        <span className="block truncate text-body font-medium text-primary">
          {order.instrument?.name ?? order.instrument?.symbol}
        </span>
        <span className="block truncate text-caption text-muted">{order.instrument?.symbol}</span>
      </span>
    </div>
  );
}

/**
 * Completed orders with server pagination. Every filter lives in the URL, so a
 * filtered view can be shared or reloaded.
 */
export function OrderHistorySection({ filters, onChange, onOpenOrder }) {
  const statusFilter =
    STATUS_FILTERS.find((item) => item.id === (filters.status ?? 'all')) ?? STATUS_FILTERS[0];
  const side = filters.side === 'buy' ? 'BUY' : filters.side === 'sell' ? 'SELL' : undefined;

  const query = useOrders({
    status: statusFilter.statuses,
    side,
    from: filters.from || undefined,
    to: filters.to || undefined,
    page: filters.page ?? 1,
    pageSize: 20,
  });

  const orders = query.data?.data ?? [];
  const meta = query.data?.meta;
  const pageCount = Math.max(1, Math.ceil((meta?.total ?? 0) / (meta?.pageSize ?? 20)));
  const dateError =
    filters.from && filters.to && filters.from > filters.to
      ? 'The start date must be on or before the end date.'
      : null;
  const hasFilters =
    statusFilter.id !== 'all' || filters.side !== 'all' || filters.from || filters.to;

  const columns = [
    {
      key: 'instrument',
      header: 'Instrument',
      render: (order) => <InstrumentCell order={order} />,
    },
    { key: 'side', header: 'Side', render: (order) => (order.side === 'BUY' ? 'Buy' : 'Sell') },
    { key: 'type', header: 'Type', render: (order) => orderTypeLabel(order) },
    {
      key: 'quantity',
      header: 'Qty',
      align: 'right',
      numeric: true,
      render: (order) => formatNumber(order.quantity),
    },
    {
      key: 'price',
      header: 'Price',
      align: 'right',
      numeric: true,
      render: (order) =>
        formatPrice(order.executionPrice ?? order.limitPrice, { showCurrency: false }),
    },
    {
      key: 'amount',
      header: 'Amount',
      align: 'right',
      render: (order) =>
        order.netAmount ? (
          <Amount value={order.netAmount} />
        ) : (
          <span className="text-muted">—</span>
        ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (order) => (
        <span className="inline-flex flex-col gap-0.5">
          <StatusBadge status={order.status} />
          {order.statusReason ? (
            <span className="text-caption text-secondary">
              {orderReasonLabel(order.statusReason)}
            </span>
          ) : null}
        </span>
      ),
    },
    {
      key: 'placedAt',
      header: 'Date',
      render: (order) => (
        <span className="text-body-s text-secondary">{formatDateTimeIST(order.placedAt)}</span>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          {STATUS_FILTERS.map((filter) => (
            <Chip
              key={filter.id}
              selected={statusFilter.id === filter.id}
              onClick={() =>
                onChange({
                  status: filter.id === 'all' ? undefined : filter.id,
                  page: 1,
                })
              }
            >
              {filter.label}
            </Chip>
          ))}
        </div>

        <div className="flex flex-wrap items-end gap-3">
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

          <div className="ml-auto flex flex-wrap items-end gap-2">
            <div className="w-40">
              <Input
                label="From"
                type="date"
                value={filters.from ?? ''}
                min={fiveYearsAgo()}
                max={new Date().toISOString().slice(0, 10)}
                onChange={(event) => onChange({ from: event.target.value || undefined, page: 1 })}
              />
            </div>
            <div className="w-40">
              <Input
                label="To"
                type="date"
                value={filters.to ?? ''}
                min={fiveYearsAgo()}
                max={new Date().toISOString().slice(0, 10)}
                onChange={(event) => onChange({ to: event.target.value || undefined, page: 1 })}
              />
            </div>
          </div>
        </div>

        {dateError ? (
          <p role="alert" className="text-body-s text-danger-text">
            {dateError}
          </p>
        ) : null}
      </div>

      {query.isPending ? (
        <div role="status" className="space-y-2">
          <span className="sr-only">Loading order history…</span>
          {[0, 1, 2, 3].map((row) => (
            <Skeleton key={row} className="h-16 w-full" />
          ))}
        </div>
      ) : null}

      {query.isError ? (
        <div role="alert" className="rounded-lg border border-default bg-surface p-5">
          <p className="text-body text-secondary">Your order history could not be loaded.</p>
          <Button variant="outline" size="sm" className="mt-3" onClick={() => query.refetch()}>
            Retry
          </Button>
        </div>
      ) : null}

      {!query.isPending && !query.isError && orders.length === 0 ? (
        <div className="rounded-lg border border-default bg-surface px-5 py-10 text-center">
          <p className="text-body text-secondary">
            {hasFilters ? 'No orders match your filters.' : 'No completed orders yet.'}
          </p>
          {hasFilters ? (
            <Button
              variant="outline"
              size="sm"
              className="mt-3"
              onClick={() =>
                onChange({
                  status: undefined,
                  side: undefined,
                  from: undefined,
                  to: undefined,
                  page: undefined,
                })
              }
            >
              Clear filters
            </Button>
          ) : (
            <Link to="/explore" className="mt-3 inline-block">
              <Button variant="primary" size="sm">
                Explore stocks
              </Button>
            </Link>
          )}
        </div>
      ) : null}

      {!query.isPending && !query.isError && orders.length > 0 ? (
        <>
          <div className="hidden md:block">
            <DataTable
              columns={columns}
              rows={orders}
              caption="Order history"
              dashedHeader
              onRowClick={onOpenOrder}
            />
          </div>

          <ul className="divide-y divide-divider rounded-lg border border-default bg-surface md:hidden">
            {orders.map((order) => (
              <li key={order.id}>
                <button
                  type="button"
                  onClick={() => onOpenOrder?.(order)}
                  className="flex w-full items-start justify-between gap-3 px-4 py-3 text-left hover:bg-hover"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-body font-medium text-primary">
                      {order.instrument?.symbol}
                    </span>
                    <span className="mt-0.5 block text-caption text-secondary">
                      {formatDateTimeIST(order.placedAt)}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <StatusBadge status={order.status} />
                    <span className="mt-1 block text-body-s tabular-nums text-primary">
                      {order.netAmount ? <Amount value={order.netAmount} /> : '—'}
                    </span>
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
