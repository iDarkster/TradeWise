import { Suspense, lazy } from 'react';
import { MARKET_DATA_NOTICE } from '../../config/market.js';
import { AboutCard } from './AboutCard.jsx';
import { InstrumentHeader } from './InstrumentHeader.jsx';
import { KeyStatsCard } from './KeyStatsCard.jsx';
import { TradeColumn } from '../trading/TradeColumn.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { useModules } from '../../hooks/useModules.js';

// Explore must not download the charting library.
const PriceChart = lazy(() =>
  import('../../components/market/PriceChart.jsx').then((module) => ({
    default: module.PriceChart,
  })),
);

function ChartFallback() {
  return (
    <div role="status" className="space-y-3 rounded-lg border border-default bg-surface p-5">
      <span className="sr-only">Loading chart…</span>
      <Skeleton className="h-8 w-64" />
      <Skeleton className="h-[300px] w-full md:h-[420px]" />
    </div>
  );
}

/**
 * Shared stock/index detail layout. The index variant hides the company
 * profile and the virtual-trading slot.
 */
export function InstrumentDetail({ instrument, status, error, onRetry, isIndex = false }) {
  const { hasModule } = useModules();
  const ready = status === 'ready' && instrument;
  const quote = instrument?.quote ?? null;
  const stats = instrument?.stats ?? null;

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,681px)_327px] lg:gap-7">
      <div className="min-w-0 space-y-6 lg:col-start-1 lg:row-start-1">
        <InstrumentHeader
          instrument={instrument}
          quote={quote}
          status={status}
          error={error}
          onRetry={onRetry}
        />

        {ready ? (
          <>
            <Suspense fallback={<ChartFallback />}>
              <PriceChart
                instrumentId={instrument.id}
                name={instrument.name}
                marketState={quote?.marketState ?? 'closed'}
                stale={Boolean(quote?.isStale)}
              />
            </Suspense>
            <p className="text-body-s text-muted">{MARKET_DATA_NOTICE}</p>
          </>
        ) : null}
      </div>

      {ready ? (
        <aside className="min-w-0 space-y-6 lg:col-start-2 lg:row-start-1 lg:sticky lg:top-[88px] lg:self-start">
          {!isIndex && hasModule('trading') ? <TradeColumn instrument={instrument} /> : null}

          <KeyStatsCard instrument={instrument} quote={quote} stats={stats} isIndex={isIndex} />

          {!isIndex ? (
            <AboutCard
              name={instrument.name}
              description={instrument.description}
              website={instrument.website}
            />
          ) : null}
        </aside>
      ) : null}
    </div>
  );
}
