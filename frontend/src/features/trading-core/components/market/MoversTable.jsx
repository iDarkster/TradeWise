import { Link } from 'react-router-dom';
import { formatPrice, formatVolume } from '../../lib/format.js';
import { DataTable } from '../ui/DataTable.jsx';
import { InstrumentLogo } from '../ui/InstrumentLogo.jsx';
import { PriceDelta } from '../ui/PriceDelta.jsx';
import { Sparkline } from '../ui/Sparkline.jsx';
import { instrumentPath } from '../../lib/instrumentPath.js';

function CompanyCell({ item }) {
  return (
    <Link
      to={instrumentPath(item)}
      className="flex min-w-0 items-center gap-3 rounded-xs focus-visible:outline-offset-4"
    >
      <InstrumentLogo symbol={item.symbol} logoUrl={item.logoUrl} size={36} />
      <span className="min-w-0">
        <span className="block truncate text-body font-medium text-primary">{item.name}</span>
        <span className="block truncate text-caption text-muted">{item.symbol}</span>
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
  {
    key: 'name',
    header: 'Company',
    render: (item) => <CompanyCell item={item} />,
  },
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
    render: (item) => <PriceCell item={item} />,
  },
  {
    key: 'volume',
    header: 'Volume',
    align: 'right',
    numeric: true,
    className: 'hidden md:table-cell',
    render: (item) => formatVolume(item.volume),
  },
];

/**
 * Top-movers table. Rows hold a company link (keyboard path); on mobile the
 * same rows become a two-line list so nothing is cramped.
 */
export function MoversTable({ items = [], caption = 'Top movers', onRowClick, emptyMessage }) {
  return (
    <div>
      <div className="hidden md:block">
        <DataTable
          columns={COLUMNS}
          rows={items}
          rowKey={(item) => item.instrumentId ?? item.symbol}
          caption={caption}
          headerClassName="text-body"
          dashedHeader
          onRowClick={onRowClick}
          emptyMessage={emptyMessage}
        />
      </div>

      <ul className="divide-y divide-divider rounded-lg border border-default md:hidden">
        {items.length === 0 ? (
          <li className="px-4 py-8 text-center text-body text-secondary">
            {emptyMessage ?? 'No data yet.'}
          </li>
        ) : (
          items.map((item) => {
            const href = instrumentPath(item);
            return (
              <li key={item.instrumentId ?? item.symbol}>
                <Link
                  to={href}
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
                      {formatPrice(item.price, {
                        currency: item.currency,
                        showCurrency: false,
                      })}
                    </span>
                    <PriceDelta value={item.change} changePercent={item.changePercent} />
                  </span>
                </Link>
              </li>
            );
          })
        )}
      </ul>
    </div>
  );
}
