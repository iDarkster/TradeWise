import { useMemo, useState } from 'react';
import { cn } from '../../lib/cn.js';
import { compareDecimal } from '../../lib/decimal.js';
import { formatPrice } from '../../lib/format.js';
import { useValueFlash } from '../../hooks/useValueFlash.js';
import { instrumentKey } from '../../lib/trading.js';
import { Badge } from '../../components/ui/Badge.jsx';
import { IconButton } from '../../components/ui/IconButton.jsx';
import { InstrumentLogo } from '../../components/ui/InstrumentLogo.jsx';
import { PriceDelta } from '../../components/ui/PriceDelta.jsx';
import { Sparkline } from '../../components/ui/Sparkline.jsx';
import { SortIcon, TrashIcon } from '../../components/ui/icons.jsx';

function nextSort(current, key) {
  if (!current || current.key !== key) return { key, direction: 'asc' };
  if (current.direction === 'asc') return { key, direction: 'desc' };
  return null;
}

/** Null/undefined prices always sort last, in both directions. */
function compareNullable(left, right, direction, compare) {
  const leftMissing = left === null || left === undefined || left === '';
  const rightMissing = right === null || right === undefined || right === '';
  if (leftMissing || rightMissing) {
    if (leftMissing && rightMissing) return 0;
    return leftMissing ? 1 : -1;
  }
  return compare(left, right) * direction;
}

const SORTERS = {
  company: (a, b, direction) =>
    compareNullable(
      a.instrument.name ?? a.instrument.symbol,
      b.instrument.name ?? b.instrument.symbol,
      direction,
      (left, right) => String(left).localeCompare(String(right), 'en-IN', { numeric: true }),
    ),
  price: (a, b, direction) =>
    compareNullable(
      a.quote?.price,
      b.quote?.price,
      direction,
      (left, right) => compareDecimal(left, right) ?? 0,
    ),
  change: (a, b, direction) =>
    compareNullable(
      a.quote?.changePercent,
      b.quote?.changePercent,
      direction,
      (left, right) => compareDecimal(left, right) ?? 0,
    ),
};

const COMPANY_LABEL = 'Company';
const PRICE_LABEL = 'Market price (1D%)';

function CompanyCell({ item }) {
  const inactive = !item.instrument.isActive;
  return (
    <div className="flex min-w-0 items-center gap-3">
      <InstrumentLogo
        symbol={item.instrument.symbol}
        logoUrl={item.instrument.logoUrl}
        size={36}
        className={cn(inactive && 'opacity-60')}
      />
      <span className="min-w-0">
        <span className="flex items-center gap-2">
          <span
            className={cn(
              'truncate text-body font-medium',
              inactive ? 'text-muted' : 'text-primary',
            )}
          >
            {item.instrument.name}
          </span>
          {item.instrument.instrumentType === 'index' ? <Badge>Index</Badge> : null}
        </span>
        <span className="block truncate text-caption text-secondary">
          {item.instrument.symbol} · {item.instrument.exchange}
          {inactive ? <span className="ml-2 text-muted">No longer available</span> : null}
        </span>
      </span>
    </div>
  );
}

function PriceCell({ item }) {
  const price = item.quote?.price ?? null;
  const flash = useValueFlash(price);

  return (
    <span className="whitespace-nowrap text-right">
      <span className={cn('block text-body font-medium tabular-nums text-primary', flash)}>
        {price === null ? '—' : formatPrice(price, { showCurrency: false })}
      </span>
      {item.quote ? (
        <PriceDelta value={item.quote.change} changePercent={item.quote.changePercent} />
      ) : (
        <span className="block text-caption text-muted">price unavailable</span>
      )}
    </span>
  );
}

function RemoveButton({ item, listName, onRemove, disabled }) {
  return (
    <IconButton
      label={`Remove ${item.instrument.name} from ${listName}`}
      size="sm"
      disabled={disabled}
      onClick={(event) => {
        event.stopPropagation();
        onRemove(item);
      }}
      className="opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
    >
      <TrashIcon />
    </IconButton>
  );
}

/**
 * Watchlist rows. Sorting is client-side and 3-state (none -> asc -> desc);
 * the default order is the server's newest-added-first order.
 */
export function WatchlistTable({
  items = [],
  listName,
  selectedKey,
  onSelect,
  onRemove,
  removingId,
}) {
  const [sort, setSort] = useState(null);

  const rows = useMemo(() => {
    if (!sort) return items;
    const sorter = SORTERS[sort.key];
    if (!sorter) return items;
    const direction = sort.direction === 'asc' ? 1 : -1;
    return [...items].sort(
      (a, b) => sorter(a, b, direction) || a.instrument.symbol.localeCompare(b.instrument.symbol),
    );
  }, [items, sort]);

  return (
    <div>
      <div className="hidden overflow-hidden rounded-lg border border-default bg-surface md:block">
        <table className="w-full border-collapse">
          <caption className="sr-only">{listName} stocks</caption>
          <thead>
            <tr className="border-b border-dashed border-divider-dashed bg-surface-2">
              <th
                scope="col"
                aria-sort={
                  sort?.key === 'company'
                    ? sort.direction === 'asc'
                      ? 'ascending'
                      : 'descending'
                    : 'none'
                }
                className="h-10 px-4 text-left text-overline uppercase text-secondary"
              >
                <button
                  type="button"
                  onClick={() => setSort((current) => nextSort(current, 'company'))}
                  className="inline-flex items-center gap-1 transition-colors hover:text-primary"
                >
                  {COMPANY_LABEL}
                  <SortIcon direction={sort?.key === 'company' ? sort.direction : 'none'} />
                </button>
              </th>
              <th
                scope="col"
                aria-sort={
                  sort?.key === 'price' || sort?.key === 'change'
                    ? sort.direction === 'asc'
                      ? 'ascending'
                      : 'descending'
                    : 'none'
                }
                className="h-10 px-4 text-right text-overline uppercase text-secondary"
              >
                <span className="inline-flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setSort((current) => nextSort(current, 'price'))}
                    className="inline-flex flex-row-reverse items-center gap-1 whitespace-nowrap transition-colors hover:text-primary"
                  >
                    {PRICE_LABEL}
                    <SortIcon direction={sort?.key === 'price' ? sort.direction : 'none'} />
                  </button>
                  <button
                    type="button"
                    aria-label="Sort by 1D%"
                    title="Sort by 1D%"
                    onClick={() => setSort((current) => nextSort(current, 'change'))}
                    className="inline-flex items-center gap-0.5 rounded-xs px-1 py-0.5 transition-colors hover:bg-hover hover:text-primary"
                  >
                    <span aria-hidden="true" className="text-caption">
                      1D%
                    </span>
                    <SortIcon direction={sort?.key === 'change' ? sort.direction : 'none'} />
                  </button>
                </span>
              </th>
              <th
                scope="col"
                className="hidden h-10 px-4 text-right text-overline uppercase text-secondary lg:table-cell"
              >
                Trend
              </th>
              <th scope="col" className="h-10 w-12 px-2">
                <span className="sr-only">Remove</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((item) => {
              const key = instrumentKey(item.instrument);
              const selected = key === selectedKey;
              const inactive = !item.instrument.isActive;
              return (
                <tr
                  key={item.itemId}
                  aria-selected={selected}
                  tabIndex={inactive ? undefined : 0}
                  onClick={inactive ? undefined : () => onSelect?.(item)}
                  onKeyDown={(event) => {
                    if (inactive || (event.key !== 'Enter' && event.key !== ' ')) return;
                    event.preventDefault();
                    onSelect?.(item);
                  }}
                  className={cn(
                    'group h-16 border-b border-divider transition-colors last:border-b-0',
                    inactive
                      ? 'cursor-default opacity-70'
                      : 'cursor-pointer hover:bg-hover focus-visible:bg-hover',
                    selected && 'bg-pill-selected',
                  )}
                >
                  <td className="px-4">
                    <CompanyCell item={item} />
                  </td>
                  <td className="px-4 text-right">
                    <PriceCell item={item} />
                  </td>
                  <td className="hidden px-4 lg:table-cell">
                    <Sparkline
                      data={item.sparkline ?? []}
                      label={`${item.instrument.symbol} 30-day trend`}
                      width={80}
                      height={24}
                      className="ml-auto h-6 w-20"
                    />
                  </td>
                  <td className="px-2 text-right">
                    {inactive ? (
                      <span className="text-body text-muted">—</span>
                    ) : (
                      <RemoveButton
                        item={item}
                        listName={listName}
                        onRemove={onRemove}
                        disabled={removingId === item.instrument.id}
                      />
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <ul className="divide-y divide-divider rounded-lg border border-default bg-surface md:hidden">
        {rows.map((item) => {
          const key = instrumentKey(item.instrument);
          const selected = key === selectedKey;
          const inactive = !item.instrument.isActive;
          return (
            <li key={item.itemId} className="flex items-center gap-2 px-3">
              <button
                type="button"
                aria-pressed={selected}
                disabled={inactive}
                onClick={() => onSelect?.(item)}
                className={cn(
                  'flex min-w-0 flex-1 items-center justify-between gap-2 py-3 text-left disabled:cursor-default',
                  selected && 'text-primary',
                )}
              >
                <span className="flex min-w-0 flex-1 items-center gap-2">
                  <InstrumentLogo
                    symbol={item.instrument.symbol}
                    logoUrl={item.instrument.logoUrl}
                    size={32}
                    className="shrink-0"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-body font-medium text-primary">
                      {item.instrument.symbol}
                    </span>
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span className="block min-w-0 truncate text-caption text-secondary">
                        {inactive ? 'No longer available' : item.instrument.name}
                      </span>
                      {item.instrument.instrumentType === 'index' ? (
                        <span className="inline-flex h-4 shrink-0 items-center rounded-pill border border-default px-1 text-[10px] leading-none text-secondary">
                          Index
                        </span>
                      ) : null}
                    </span>
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block text-body font-medium tabular-nums text-primary">
                    {item.quote?.price
                      ? formatPrice(item.quote.price, { showCurrency: false })
                      : '—'}
                  </span>
                  {item.quote ? (
                    <PriceDelta
                      value={item.quote.change}
                      changePercent={item.quote.changePercent}
                    />
                  ) : null}
                </span>
              </button>
              <IconButton
                label={`Remove ${item.instrument.name} from ${listName}`}
                size="sm"
                disabled={removingId === item.instrument.id}
                onClick={() => onRemove(item)}
              >
                <TrashIcon />
              </IconButton>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
