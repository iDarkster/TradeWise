import { Link } from 'react-router-dom';
import { cn } from '../../lib/cn.js';
import { formatAsOf, formatPrice } from '../../lib/format.js';
import { useValueFlash } from '../../hooks/useValueFlash.js';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { InstrumentLogo } from '../../components/ui/InstrumentLogo.jsx';
import { PriceDelta } from '../../components/ui/PriceDelta.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { AddToWatchlistButton } from '../watchlist/AddToWatchlistButton.jsx';
import { useModules } from '../../hooks/useModules.js';

const MARKET_LABEL = {
  open: 'Market open',
  pre: 'Pre-open',
  closed: 'Market closed',
  post: 'Market closed',
};

/**
 * Reusable instrument header (name, price, delta, data freshness). The full
 * detail page will reuse this with charts and order actions below it.
 */
export function InstrumentHeader({ instrument, quote, status, error, onRetry }) {
  const { hasModule } = useModules();
  if (status === 'loading') {
    return (
      <div role="status" className="space-y-3">
        <span className="sr-only">Loading instrument…</span>
        <div className="flex items-center gap-3">
          <Skeleton className="h-10 w-10" rounded="rounded-sm" />
          <div className="space-y-2">
            <Skeleton className="h-5 w-52" />
            <Skeleton className="h-3.5 w-32" />
          </div>
        </div>
        <Skeleton className="h-10 w-44" />
        <Skeleton className="h-4 w-36" />
      </div>
    );
  }

  if (status === 'notfound') {
    return (
      <EmptyState
        title="Instrument not found"
        description="This symbol is not available on TradeWise."
        action={
          <Link to="/explore">
            <Button variant="primary">Back to Explore</Button>
          </Link>
        }
      />
    );
  }

  if (status === 'error') {
    return (
      <EmptyState
        title="Could not load this instrument"
        description={error?.message ?? 'The market data service did not respond.'}
        action={
          <Button variant="primary" onClick={onRetry}>
            Try again
          </Button>
        }
      />
    );
  }

  const isIndex = instrument.instrumentType === 'index';
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-start lg:gap-x-4">
      <div className="flex items-start gap-3 lg:col-start-1 lg:row-start-1">
        <InstrumentLogo symbol={instrument.symbol} logoUrl={instrument.logoUrl} size={40} />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-h2 text-primary">{instrument.name}</h1>
          <p className="mt-0.5 text-body-s text-secondary">
            {instrument.symbol} · {instrument.exchange}
          </p>
        </div>
        {instrument.sector ? (
          <Badge className="ml-auto hidden shrink-0 sm:inline-flex">{instrument.sector}</Badge>
        ) : null}
      </div>

      {/* Right-aligned beside the identity on desktop; below the price on
          smaller screens. Watchlist toggle is available for stocks and indices. */}
      {hasModule('watchlist') ? (
        <div className="order-4 flex w-full flex-wrap gap-2 lg:order-none lg:col-start-2 lg:row-start-1 lg:w-auto lg:justify-end">
          <AddToWatchlistButton instrument={instrument} />
        </div>
      ) : null}

      <div className="order-2 lg:col-span-2 lg:col-start-1 lg:row-start-2 lg:order-none">
        <InstrumentPrice quote={quote} isIndex={isIndex} currency={instrument.currency} />
      </div>

      {quote ? (
        <div className="order-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-body-s text-secondary lg:col-span-2 lg:col-start-1 lg:row-start-3 lg:order-none">
          <span>{formatAsOf(quote.asOf)}</span>
          <span aria-hidden="true" className="text-muted">
            ·
          </span>
          <span>{MARKET_LABEL[quote.marketState] ?? 'Market closed'}</span>
          {quote.isStale ? <Badge tone="warning">Delayed data</Badge> : null}
        </div>
      ) : null}
    </div>
  );
}

function InstrumentPrice({ quote, isIndex, currency }) {
  const flash = useValueFlash(quote?.price);

  if (!quote) {
    return <p className="text-body text-secondary">Price unavailable right now.</p>;
  }

  return (
    <div className="flex flex-wrap items-baseline gap-3">
      <span className={cn('px-1 text-display tabular-nums text-primary transition-colors', flash)}>
        {formatPrice(quote.price, { currency, showCurrency: !isIndex })}
      </span>
      <PriceDelta value={quote.change} changePercent={quote.changePercent} size="md" />
    </div>
  );
}
