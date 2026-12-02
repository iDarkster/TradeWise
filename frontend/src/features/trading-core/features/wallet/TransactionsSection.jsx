import { useSearchParams } from 'react-router-dom';
import { Amount } from '../../components/ui/Amount.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Chip } from '../../components/ui/Chip.jsx';
import { DataTable } from '../../components/ui/DataTable.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { Input } from '../../components/ui/Input.jsx';
import { Pagination } from '../../components/ui/Pagination.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { useWalletTransactions } from '../../hooks/wallet/index.js';
import {
  TRANSACTION_FILTERS,
  entryLabel,
  formatDateTimeIST,
  isZeroMoney,
  typesParamForFilter,
} from '../../lib/wallet.js';

const PAGE_SIZE = 20;
const DEFAULT_STATE = { filter: 'all', from: '', to: '', page: 1 };

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function readDate(value) {
  return value && DATE_PATTERN.test(value) ? value : '';
}

/** URL query params are the single source of truth for filters and paging. */
function readState(params) {
  const filter = TRANSACTION_FILTERS.some((item) => item.id === params.get('filter'))
    ? params.get('filter')
    : 'all';
  const rawPage = Number(params.get('page'));

  return {
    filter,
    from: readDate(params.get('from')),
    to: readDate(params.get('to')),
    page: Number.isInteger(rawPage) && rawPage >= 1 ? rawPage : 1,
  };
}

function writeParams(state) {
  const params = new URLSearchParams();
  if (state.filter !== 'all') params.set('filter', state.filter);
  if (state.from) params.set('from', state.from);
  if (state.to) params.set('to', state.to);
  if (state.page > 1) params.set('page', String(state.page));
  return params;
}

function DetailsCell({ entry }) {
  return (
    <span className="block min-w-0">
      <span className="block text-body font-medium text-primary">
        {entryLabel(entry.entryType)}
      </span>
      <span className="block truncate text-caption text-muted">{entry.description}</span>
    </span>
  );
}

function ReservedCell({ entry }) {
  if (isZeroMoney(entry.reservedDelta)) {
    return <span className="text-body text-muted">—</span>;
  }
  return <Amount value={entry.reservedDelta} signed />;
}

const COLUMNS = [
  {
    key: 'createdAt',
    header: 'Date & time',
    className: 'whitespace-nowrap',
    render: (entry) => (
      <time dateTime={entry.createdAt} className="text-body text-secondary">
        {formatDateTimeIST(entry.createdAt)}
      </time>
    ),
  },
  { key: 'details', header: 'Details', render: (entry) => <DetailsCell entry={entry} /> },
  {
    key: 'availableDelta',
    header: 'Change in available',
    align: 'right',
    numeric: true,
    render: (entry) => <Amount value={entry.availableDelta} signed />,
  },
  {
    key: 'reservedDelta',
    header: 'Change in reserved',
    align: 'right',
    numeric: true,
    className: 'hidden sm:table-cell',
    render: (entry) => <ReservedCell entry={entry} />,
  },
  {
    key: 'availableAfter',
    header: 'Balance after',
    align: 'right',
    numeric: true,
    render: (entry) => <Amount value={entry.availableAfter} tone="neutral" />,
  },
];

function MobileRows({ items }) {
  return (
    <ul className="divide-y divide-divider rounded-lg border border-default md:hidden">
      {items.map((entry) => (
        <li key={entry.id} className="flex items-start justify-between gap-4 px-4 py-3">
          <span className="min-w-0">
            <span className="block text-body font-medium text-primary">
              {entryLabel(entry.entryType)}
            </span>
            <span className="mt-0.5 block text-caption text-muted">
              {formatDateTimeIST(entry.createdAt)}
            </span>
          </span>
          <span className="shrink-0 text-right">
            <span className="block text-body font-medium">
              <Amount value={entry.availableDelta} signed />
            </span>
            {isZeroMoney(entry.reservedDelta) ? null : (
              <span className="mt-0.5 block text-caption text-muted">
                Reserved <Amount value={entry.reservedDelta} signed tone="muted" />
              </span>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Transactions: filter chips, date range, table/mobile rows, paging and URL sync. */
export function TransactionsSection() {
  const [searchParams, setSearchParams] = useSearchParams();
  const state = readState(searchParams);
  const update = (patch) => setSearchParams(writeParams({ ...state, ...patch }));

  const dateError =
    state.from && state.to && state.from > state.to
      ? 'From date must be on or before the to date.'
      : null;

  const query = useWalletTransactions(
    {
      types: typesParamForFilter(state.filter),
      from: state.from || undefined,
      to: state.to || undefined,
      page: state.page,
      pageSize: PAGE_SIZE,
    },
    { enabled: !dateError },
  );

  const items = query.data?.data ?? [];
  const total = query.data?.meta?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const loading = query.isPending || query.isPlaceholderData;
  const failed = query.isError || query.isRefetchError;
  const hasFilters = state.filter !== 'all' || Boolean(state.from) || Boolean(state.to);

  const clearFilters = () => setSearchParams(writeParams(DEFAULT_STATE));

  return (
    <section aria-labelledby="transactions-heading" className="space-y-5">
      <h2 id="transactions-heading" className="text-h3 text-primary">
        Transactions
      </h2>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div role="group" aria-label="Filter by type" className="flex flex-wrap gap-2">
          {TRANSACTION_FILTERS.map((filter) => (
            <Chip
              key={filter.id}
              selected={state.filter === filter.id}
              onClick={() => update({ filter: filter.id, page: 1 })}
            >
              {filter.label}
            </Chip>
          ))}
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
          <Input
            type="date"
            aria-label="From date"
            value={state.from}
            max={state.to || undefined}
            onChange={(event) => update({ from: event.target.value, page: 1 })}
            containerClassName="w-full sm:w-[160px]"
          />
          <Input
            type="date"
            aria-label="To date"
            value={state.to}
            min={state.from || undefined}
            onChange={(event) => update({ to: event.target.value, page: 1 })}
            containerClassName="w-full sm:w-[160px]"
          />
        </div>
      </div>

      {dateError ? (
        <p role="alert" className="text-body-s text-danger-text">
          {dateError}
        </p>
      ) : null}

      {loading ? (
        <div role="status" className="space-y-2">
          <span className="sr-only">Loading transactions…</span>
          {[0, 1, 2, 3, 4].map((row) => (
            <Skeleton key={row} className="h-16 w-full" />
          ))}
        </div>
      ) : null}

      {!loading && failed ? (
        <div role="alert" className="rounded-lg border border-default bg-surface p-5">
          <p className="text-body text-secondary">Your transactions could not be loaded.</p>
          <Button variant="outline" size="sm" className="mt-3" onClick={() => query.refetch()}>
            Retry
          </Button>
        </div>
      ) : null}

      {!loading && !failed && items.length === 0 ? (
        <div className="rounded-lg border border-default bg-surface">
          <EmptyState
            title={hasFilters ? 'No transactions match your filters' : 'No transactions yet'}
            description={
              hasFilters
                ? 'Try a different type or date range.'
                : 'Virtual funds and order activity will appear here.'
            }
            action={
              hasFilters ? (
                <Button variant="tint" size="md" onClick={clearFilters}>
                  Clear filters
                </Button>
              ) : null
            }
          />
        </div>
      ) : null}

      {!loading && !failed && items.length > 0 ? (
        <>
          <div className="hidden md:block">
            <DataTable
              columns={COLUMNS}
              rows={items}
              rowKey={(entry) => entry.id}
              caption="Wallet transactions"
              headerClassName="text-body"
              dashedHeader
            />
          </div>
          <MobileRows items={items} />

          <div className="flex flex-col items-center justify-between gap-3 sm:flex-row">
            <p className="text-caption text-muted">
              Showing {(state.page - 1) * PAGE_SIZE + 1}–
              {(state.page - 1) * PAGE_SIZE + items.length} of {total}
            </p>
            <Pagination
              page={state.page}
              pageCount={pageCount}
              onPageChange={(page) => update({ page })}
            />
          </div>
        </>
      ) : null}
    </section>
  );
}
