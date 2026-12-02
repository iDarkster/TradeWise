import { Link } from 'react-router-dom';
import { useIndices, useMarketStatus } from '../../hooks/market/index.js';
import { useValueFlash } from '../../hooks/useValueFlash.js';
import { cn } from '../../lib/cn.js';
import { formatAsOf, formatPrice } from '../../lib/format.js';
import { Badge } from '../ui/Badge.jsx';
import { PriceDelta } from '../ui/PriceDelta.jsx';
import { Skeleton } from '../ui/Skeleton.jsx';

const STATUS_LABEL = {
  open: 'Market open',
  pre: 'Pre-open',
  closed: 'Market closed',
};

function TickerItem({ quote }) {
  const flash = useValueFlash(quote.price);

  return (
    <li className="shrink-0">
      <Link
        to={`/indices/${encodeURIComponent(quote.symbol)}`}
        className="flex items-center gap-3 rounded-xs px-2 py-1 transition-colors hover:bg-hover focus-visible:bg-hover"
      >
        <span className="text-body text-secondary">{quote.name ?? quote.symbol}</span>
        <span
          className={cn(
            'px-1 text-body font-semibold tabular-nums text-primary transition-colors',
            flash,
          )}
        >
          {formatPrice(quote.price, { showCurrency: false })}
        </span>
        <PriceDelta value={quote.change} changePercent={quote.changePercent} />
      </Link>
    </li>
  );
}

/**
 * 44px index strip under the header (Stocks area only). Every state keeps the
 * same height, so nothing jumps while data loads or fails.
 */
export function IndexTickerStrip() {
  const indices = useIndices();
  const status = useMarketStatus();

  const items = indices.data ?? [];
  const failed = indices.isError || indices.isRefetchError;
  const newest = items.reduce((latest, item) => (item.asOf > latest ? item.asOf : latest), '');
  const anyStale = items.some((item) => item.isStale);
  const state = status.data?.state ?? indices.data?.meta?.marketState ?? 'closed';

  if (!indices.isPending && !failed && items.length === 0) return null;

  return (
    <div className="border-b border-divider bg-surface">
      <div className="flex h-11 w-full items-center gap-3 overflow-x-auto px-4 [mask-image:linear-gradient(to_right,transparent,black_16px,black_calc(100%_-_16px),transparent)] md:px-6 md:[mask-image:none]">
        <Badge
          tone={state === 'open' ? 'success' : 'neutral'}
          className="shrink-0 whitespace-nowrap"
        >
          {STATUS_LABEL[state] ?? 'Market closed'}
        </Badge>

        {indices.isPending ? (
          <div className="flex items-center gap-3" role="status">
            <span className="sr-only">Loading market indices…</span>
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-4 w-16" />
            <Skeleton className="h-3 w-14" />
          </div>
        ) : null}

        {failed ? (
          <div className="flex items-center gap-2 text-body-s">
            <span className="text-secondary">Market data unavailable</span>
            <span aria-hidden="true" className="text-muted">
              ·
            </span>
            <button
              type="button"
              onClick={() => indices.refetch()}
              className="rounded-xs font-medium text-link-alt hover:underline"
            >
              Retry
            </button>
          </div>
        ) : null}

        {!indices.isPending && !failed ? (
          <>
            <span className="hidden shrink-0 text-caption text-muted sm:inline">
              {newest ? formatAsOf(newest) : ''}
            </span>
            {anyStale ? (
              <Badge tone="warning" className="hidden shrink-0 sm:inline-flex">
                Delayed data
              </Badge>
            ) : null}
            <span aria-hidden="true" className="hidden h-4 w-px shrink-0 bg-divider sm:block" />
            <ul className="flex min-w-0 items-center gap-1 overflow-x-auto">
              {items.map((quote) => (
                <TickerItem key={quote.instrumentId} quote={quote} />
              ))}
            </ul>
          </>
        ) : null}
      </div>
    </div>
  );
}
