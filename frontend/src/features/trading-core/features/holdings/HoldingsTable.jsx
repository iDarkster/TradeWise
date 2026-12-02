import { useMemo, useState } from 'react';
import { cn } from '../../lib/cn.js';
import { compareDecimal } from '../../lib/decimal.js';
import { formatNumber, formatPercent, formatPrice } from '../../lib/format.js';
import { useValueFlash } from '../../hooks/useValueFlash.js';
import { instrumentKey } from '../../lib/trading.js';
import { Amount } from '../../components/ui/Amount.jsx';
import { InstrumentLogo } from '../../components/ui/InstrumentLogo.jsx';
import { PriceDelta } from '../../components/ui/PriceDelta.jsx';
import { Sparkline } from '../../components/ui/Sparkline.jsx';
import { SortIcon } from '../../components/ui/icons.jsx';

function compareMoney(a, b, direction) {
  if (a === null || a === undefined) return b === null || b === undefined ? 0 : 1;
  if (b === null || b === undefined) return -1;
  const result = compareDecimal(a, b) ?? 0;
  return result * direction;
}

const SORT_KEYS = {
  company: 'company',
  price: 'dayChangePercent',
  returns: 'unrealizedPnl',
  current: 'currentValue',
};

const SORTERS = {
  company: (a, b) => a.instrument.symbol.localeCompare(b.instrument.symbol),
  currentValue: (a, b) => compareMoney(a.currentValue, b.currentValue, 1),
  unrealizedPnl: (a, b) => compareMoney(a.unrealizedPnl, b.unrealizedPnl, 1),
  dayChangePercent: (a, b) => compareMoney(a.dayChangePercent, b.dayChangePercent, 1),
};

const COLUMNS = [
  { key: 'company', label: 'Company', align: 'left', sortable: true },
  { key: 'price', label: 'Market price (1D%)', align: 'right', sortable: true },
  { key: 'returns', label: 'Returns (%)', align: 'right', sortable: true },
  { key: 'current', label: 'Current (Invested)', align: 'right', sortable: true },
];

function nextSort(current, key) {
  if (!current || current.key !== key) return { key, direction: 'asc' };
  if (current.direction === 'asc') return { key, direction: 'desc' };
  return null;
}

function CompanyCell({ holding }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <InstrumentLogo symbol={holding.instrument.symbol} logoUrl={holding.instrument.logoUrl} size={36} />
      <span className="min-w-0">
        <span className="block truncate text-body font-medium text-primary">
          {holding.instrument.name ?? holding.instrument.symbol}
        </span>
        <span className="block truncate text-caption text-secondary">
          {formatNumber(holding.quantity)} share{holding.quantity === 1 ? '' : 's'} · Avg{' '}
          {formatPrice(holding.avgPrice, { showCurrency: false })}
          {holding.reservedQuantity > 0 ? (
            <span className="ml-1 text-muted">
              ({formatNumber(holding.reservedQuantity)} reserved)
            </span>
          ) : null}
        </span>
      </span>
    </div>
  );
}

function PriceCell({ holding, sparkline }) {
  const flash = useValueFlash(holding.currentPrice);
  return (
    <div className="flex items-center justify-end gap-3">
      <Sparkline
        data={sparkline ?? []}
        trend={Number(holding.currentPrice) >= Number(holding.investedAmount) ? 'up' : 'down'}
        label={`${holding.instrument.symbol} 30-day trend`}
        width={64}
        height={22}
        className="hidden h-[22px] w-16 shrink-0 lg:block"
      />
      <span className="text-right">
        <span className={cn('block text-body font-medium tabular-nums text-primary', flash)}>
          {holding.currentPrice === null
            ? '—'
            : formatPrice(holding.currentPrice, { showCurrency: false })}
        </span>
        {holding.dayChange === null ? (
          <span className="block text-caption text-muted">price unavailable</span>
        ) : (
          <PriceDelta value={holding.dayChange} changePercent={holding.dayChangePercent} />
        )}
      </span>
    </div>
  );
}

function ReturnsCell({ holding }) {
  return (
    <span className="inline-flex flex-col items-end">
      <Amount value={holding.unrealizedPnl} signed tone="auto" className="text-body" />
      {holding.unrealizedPnlPercent ? (
        <span className="text-caption text-secondary">
          ({formatPercent(holding.unrealizedPnlPercent)})
        </span>
      ) : null}
    </span>
  );
}

/**
 * Sortable holdings table (3-state headers, aria-sort) with a mobile list
 * variant. A row selects the stock for the trade panel.
 */
export function HoldingsTable({ holdings = [], selectedKey, onSelect, sparklines = {} }) {
  const [sort, setSort] = useState({ key: 'currentValue', direction: 'desc' });

  const rows = useMemo(() => {
    if (!sort) return holdings;
    const sortKey = SORT_KEYS[sort.key] ?? 'company';
    const sorter = SORTERS[sortKey];
    const direction = sort.direction === 'asc' ? 1 : -1;
    return [...holdings].sort((a, b) => sorter(a, b) * direction);
  }, [holdings, sort]);

  return (
    <div>
      <div className="hidden overflow-hidden rounded-lg border border-default bg-surface md:block">
        <table className="w-full border-collapse">
          <caption className="sr-only">Your holdings</caption>
          <thead>
            <tr className="border-b border-dashed border-divider-dashed bg-surface-2">
              {COLUMNS.map((column) => {
                const active = sort?.key === column.key ? sort.direction : 'none';
                return (
                  <th
                    key={column.key}
                    scope="col"
                    aria-sort={
                      active === 'asc' ? 'ascending' : active === 'desc' ? 'descending' : 'none'
                    }
                    className={cn(
                      'h-10 px-4 text-overline uppercase text-secondary',
                      column.align === 'right' ? 'text-right' : 'text-left',
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => setSort((current) => nextSort(current, column.key))}
                      className={cn(
                        'inline-flex items-center gap-1 transition-colors hover:text-primary',
                        column.align === 'right' && 'flex-row-reverse',
                      )}
                    >
                      {column.label}
                      <SortIcon direction={active} />
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map((holding) => {
              const key = instrumentKey(holding.instrument);
              const selected = key === selectedKey;
              return (
                <tr
                  key={key}
                  aria-selected={selected}
                  tabIndex={0}
                  onClick={() => onSelect?.(holding)}
                  onKeyDown={(event) => {
                    if (event.key !== 'Enter' && event.key !== ' ') return;
                    event.preventDefault();
                    onSelect?.(holding);
                  }}
                  className={cn(
                    'h-16 cursor-pointer border-b border-divider transition-colors last:border-b-0',
                    selected ? 'bg-pill-selected' : 'hover:bg-hover',
                  )}
                >
                  <td className="px-4">
                    <CompanyCell holding={holding} />
                  </td>
                  <td className="px-4">
                    <PriceCell holding={holding} sparkline={sparklines[holding.instrument.id]} />
                  </td>
                  <td className="px-4 text-right">
                    <ReturnsCell holding={holding} />
                  </td>
                  <td className="px-4 text-right">
                    <span className="block text-body font-medium tabular-nums text-primary">
                      <Amount value={holding.currentValue} tone="neutral" />
                    </span>
                    <span className="block text-caption tabular-nums text-secondary">
                      <Amount value={holding.investedAmount} tone="muted" />
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <ul className="divide-y divide-divider rounded-lg border border-default bg-surface md:hidden">
        {rows.map((holding) => {
          const key = instrumentKey(holding.instrument);
          const selected = key === selectedKey;
          return (
            <li key={key}>
              <button
                type="button"
                aria-pressed={selected}
                onClick={() => onSelect?.(holding)}
                className={cn(
                  'flex w-full items-start justify-between gap-3 px-4 py-3 text-left',
                  selected ? 'bg-pill-selected' : 'hover:bg-hover',
                )}
              >
                <span className="flex min-w-0 items-center gap-3">
                  <InstrumentLogo symbol={holding.instrument.symbol} logoUrl={holding.instrument.logoUrl} size={32} />
                  <span className="min-w-0">
                    <span className="block truncate text-body font-medium text-primary">
                      {holding.instrument.symbol}
                    </span>
                    <span className="block truncate text-caption text-secondary">
                      {formatNumber(holding.quantity)} shares · Avg{' '}
                      {formatPrice(holding.avgPrice, { showCurrency: false })}
                    </span>
                    <span className="mt-0.5 block text-body-s">
                      <Amount value={holding.unrealizedPnl} signed tone="auto" />
                    </span>
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block text-body font-medium tabular-nums text-primary">
                    {holding.currentPrice === null
                      ? '—'
                      : formatPrice(holding.currentPrice, { showCurrency: false })}
                  </span>
                  {holding.dayChange === null ? null : (
                    <PriceDelta
                      value={holding.dayChange}
                      changePercent={holding.dayChangePercent}
                    />
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
