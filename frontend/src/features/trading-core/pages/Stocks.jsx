import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { instrumentPath } from '../lib/instrumentPath.js';
import { Button } from '../components/ui/Button.jsx';
import { Chip } from '../components/ui/Chip.jsx';
import { DataTable } from '../components/ui/DataTable.jsx';
import { Input } from '../components/ui/Input.jsx';
import { InstrumentLogo } from '../components/ui/InstrumentLogo.jsx';
import { Pagination } from '../components/ui/Pagination.jsx';
import { Popover } from '../components/ui/Popover.jsx';
import { PriceDelta } from '../components/ui/PriceDelta.jsx';
import { Skeleton } from '../components/ui/Skeleton.jsx';
import { Sparkline } from '../components/ui/Sparkline.jsx';
import { ChevronDownIcon, SearchIcon } from '../components/ui/icons.jsx';
import { useDebouncedValue } from '../hooks/useDebouncedValue.js';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';
import { useSectors, useStocksScreener } from '../hooks/market/index.js';
import { formatPrice, formatVolume } from '../lib/format.js';

const PAGE_SIZE = 20;
const SORT_KEYS = ['symbol', 'name', 'price', 'changePercent', 'volume'];
const DEFAULTS = { q: '', sector: null, sort: null, order: 'asc', page: 1 };

/** URL params are the single source of truth; anything invalid falls back. */
function readState(params) {
  const rawPage = Number(params.get('page'));
  const sortParam = params.get('sort');
  const sort = SORT_KEYS.includes(sortParam) ? sortParam : null;

  return {
    q: (params.get('q') ?? '').slice(0, 50),
    sector: (params.get('sector') ?? '').slice(0, 100) || null,
    sort,
    order: sort && params.get('order') === 'desc' ? 'desc' : 'asc',
    page: Number.isInteger(rawPage) && rawPage >= 1 ? rawPage : 1,
  };
}

function writeParams(state) {
  const params = new URLSearchParams();
  if (state.q) params.set('q', state.q);
  if (state.sector) params.set('sector', state.sector);
  if (state.sort) {
    params.set('sort', state.sort);
    params.set('order', state.order);
  }
  if (state.page > 1) params.set('page', String(state.page));
  return params;
}

function CompanyCell({ item }) {
  return (
    <Link
      to={instrumentPath(item)}
      className="flex min-w-0 items-center gap-3 rounded-xs focus-visible:outline-offset-4"
    >
      <InstrumentLogo symbol={item.symbol} logoUrl={item.logoUrl} size={36} />
      <span className="min-w-0">
        <span className="block truncate text-body font-medium text-primary">{item.name}</span>
        <span className="block truncate text-caption text-muted">
          {item.symbol} · {item.exchange}
        </span>
      </span>
    </Link>
  );
}

function PriceCell({ item }) {
  return (
    <div className="flex flex-col items-end gap-0.5">
      <span className="text-body font-medium tabular-nums text-primary">
        {formatPrice(item.price, { currency: item.currency, showCurrency: false })}
      </span>
      <PriceDelta value={item.change} changePercent={item.changePercent} />
    </div>
  );
}

const COLUMNS = [
  { key: 'name', header: 'Company', sortable: true, render: (item) => <CompanyCell item={item} /> },
  {
    key: 'sparkline',
    header: 'Trend',
    className: 'hidden lg:table-cell',
    render: (item) => (
      <Sparkline
        data={item.sparkline}
        trend={Number(item.change) >= 0 ? 'up' : 'down'}
        label={`${item.symbol} price trend`}
        width={90}
        height={24}
      />
    ),
  },
  {
    key: 'price',
    header: 'Price',
    align: 'right',
    numeric: true,
    sortable: true,
    render: (item) => <PriceCell item={item} />,
  },
  {
    key: 'changePercent',
    header: '1D change',
    align: 'right',
    numeric: true,
    sortable: true,
    className: 'hidden sm:table-cell',
    render: (item) => <PriceDelta value={item.changePercent} />,
  },
  {
    key: 'volume',
    header: 'Volume',
    align: 'right',
    numeric: true,
    sortable: true,
    className: 'hidden md:table-cell',
    render: (item) => formatVolume(item.volume),
  },
];

function SectorFilter({ sector, sectors, onChange }) {
  return (
    <Popover
      label="Filter by sector"
      trigger={
        <Chip selected={Boolean(sector)} className="max-w-[220px]">
          <span className="truncate">{sector ?? 'All sectors'}</span>
          <ChevronDownIcon className="h-3.5 w-3.5 shrink-0" />
        </Chip>
      }
    >
      <ul className="max-h-72 min-w-[200px] overflow-y-auto">
        <li>
          <button
            type="button"
            onClick={() => onChange(null)}
            aria-pressed={!sector}
            className="w-full rounded-xs px-2 py-2 text-left text-body text-primary hover:bg-hover"
          >
            All sectors
          </button>
        </li>
        {sectors.map((row) => (
          <li key={row.sector}>
            <button
              type="button"
              onClick={() => onChange(row.sector)}
              aria-pressed={sector === row.sector}
              className="w-full rounded-xs px-2 py-2 text-left text-body text-primary hover:bg-hover"
            >
              {row.sector}
            </button>
          </li>
        ))}
      </ul>
    </Popover>
  );
}

function SkeletonRows({ rows = 8 }) {
  return (
    <div role="status" className="space-y-2">
      <span className="sr-only">Loading stocks…</span>
      {Array.from({ length: rows }, (_, index) => (
        <Skeleton key={index} className="h-16 w-full" />
      ))}
    </div>
  );
}

function MobileList({ items }) {
  return (
    <ul className="divide-y divide-divider rounded-lg border border-default md:hidden">
      {items.map((item) => (
        <li key={item.instrumentId}>
          <Link
            to={instrumentPath(item)}
            className="flex min-h-[64px] items-center justify-between gap-4 px-4 py-3 transition-colors hover:bg-hover"
          >
            <span className="flex min-w-0 items-center gap-3">
              <InstrumentLogo symbol={item.symbol} logoUrl={item.logoUrl} size={32} />
              <span className="min-w-0">
                <span className="block truncate text-body font-medium text-primary">
                  {item.name}
                </span>
                <span className="block truncate text-caption text-muted">{item.symbol}</span>
              </span>
            </span>
            <span className="shrink-0 text-right">
              <span className="block text-body font-medium tabular-nums text-primary">
                {formatPrice(item.price, { currency: item.currency, showCurrency: false })}
              </span>
              <PriceDelta value={item.change} changePercent={item.changePercent} />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** All-stocks screener: server-side search, sector filter, sort and paging. */
export default function Stocks() {
  useDocumentTitle('All stocks');
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const state = readState(searchParams);

  const [term, setTerm] = useState(state.q);

  // URL -> input (Back/Forward, or a link into the page).
  useEffect(() => {
    setTerm(state.q);
  }, [state.q]);

  const debounced = useDebouncedValue(term, 300);
  const update = (patch) => setSearchParams(writeParams({ ...state, ...patch }));

  // input -> URL, debounced. The current filters are read from the URL itself
  // so typing never re-runs this effect before the debounce fires.
  useEffect(() => {
    const next = debounced.trim();
    // Wait until the debounce has caught up with the input (and never fight a
    // "Clear filters" reset that just emptied the field).
    if (next !== term.trim()) return;
    if (next === (searchParams.get('q') ?? '')) return;
    setSearchParams(writeParams({ ...readState(searchParams), q: next, page: 1 }));
  }, [debounced, term, searchParams, setSearchParams]);

  const query = useStocksScreener({
    q: state.q || undefined,
    sector: state.sector ?? undefined,
    sort: state.sort ?? undefined,
    order: state.sort ? state.order : undefined,
    page: state.page,
    pageSize: PAGE_SIZE,
    sparkline: true,
  });
  const sectors = useSectors();

  const items = query.data?.data ?? [];
  const meta = query.data?.meta;
  const total = meta?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const failed = query.isError || query.isRefetchError;
  const loading = query.isPending || query.isPlaceholderData;

  const sort = state.sort ? { key: state.sort, direction: state.order } : null;
  const clearFilters = () => {
    setTerm('');
    setSearchParams(writeParams({ ...DEFAULTS, page: 1 }));
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-h1 text-primary">All stocks</h1>
        <p className="mt-1 text-body text-secondary">
          Search, filter and sort every equity available on TradeWise.
        </p>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <Input
            type="search"
            aria-label="Search stocks"
            placeholder="Search by name or symbol"
            value={term}
            onChange={(event) => setTerm(event.target.value)}
            className="pl-9"
          />
        </div>
        <SectorFilter
          sector={state.sector}
          sectors={sectors.data ?? []}
          onChange={(sector) => update({ sector, page: 1 })}
        />
      </div>

      <p aria-live="polite" className="text-body-s text-secondary">
        {loading ? 'Loading stocks…' : `${total} ${total === 1 ? 'stock' : 'stocks'}`}
      </p>

      {loading ? <SkeletonRows /> : null}

      {!loading && failed ? (
        <div role="alert" className="rounded-lg border border-default bg-surface p-5">
          <p className="text-body text-secondary">Stocks could not be loaded.</p>
          <Button variant="outline" size="sm" className="mt-3" onClick={() => query.refetch()}>
            Retry
          </Button>
        </div>
      ) : null}

      {!loading && !failed && items.length === 0 ? (
        <div className="rounded-lg border border-default bg-surface px-6 py-12 text-center">
          <h2 className="text-h4 text-primary">No stocks match your filters</h2>
          <p className="mt-1 text-body text-secondary">Try a different search term or sector.</p>
          <Button variant="tint" size="md" className="mt-4" onClick={clearFilters}>
            Clear filters
          </Button>
        </div>
      ) : null}

      {!loading && !failed && items.length > 0 ? (
        <>
          <div className="hidden md:block">
            <DataTable
              columns={COLUMNS}
              rows={items}
              rowKey={(row) => row.instrumentId}
              caption="All stocks"
              headerClassName="text-body"
              dashedHeader
              sort={sort}
              onSortChange={(next) =>
                update(
                  next
                    ? { sort: next.key, order: next.direction, page: 1 }
                    : { sort: null, order: 'asc', page: 1 },
                )
              }
              onRowClick={(row) => navigate(instrumentPath(row))}
            />
          </div>
          <MobileList items={items} />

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
    </div>
  );
}
