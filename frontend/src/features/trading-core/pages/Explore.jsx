import { useState } from 'react';
import { Link } from 'react-router-dom';
import { InvestmentsSummaryCard } from '../components/market/InvestmentsSummaryCard.jsx';
import { MarketStatusCard } from '../components/market/MarketStatusCard.jsx';
import { ProductsToolsList } from '../components/market/ProductsToolsList.jsx';
import { MoversTable } from '../components/market/MoversTable.jsx';
import { SectorTable } from '../components/market/SectorTable.jsx';
import { StockCard } from '../components/market/StockCard.jsx';
import { Button } from '../components/ui/Button.jsx';
import { FilterPill } from '../components/ui/Chip.jsx';
import { Skeleton } from '../components/ui/Skeleton.jsx';
import { useMovers, useSectors } from '../hooks/market/index.js';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';

const MOVER_TABS = [
  { type: 'gainers', label: 'Gainers' },
  { type: 'losers', label: 'Losers' },
  { type: 'volume', label: 'Volume shockers' },
];

function Section({ id, title, action, children }) {
  return (
    <section aria-labelledby={`${id}-heading`} className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <h2 id={`${id}-heading`} className="text-h2 text-primary">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function SectionError({ message, onRetry, label }) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-default bg-surface p-5"
    >
      <p className="text-body text-secondary">{message}</p>
      <Button variant="outline" size="sm" onClick={onRetry} aria-label={`Retry ${label}`}>
        Retry
      </Button>
    </div>
  );
}

function MostActiveSection() {
  const query = useMovers('volume', 4);
  const items = query.data ?? [];
  const failed = query.isError || query.isRefetchError;

  return (
    <Section
      id="most-active"
      title="Most active stocks"
      action={
        <Link
          to="/stocks?sort=volume&order=desc"
          className="shrink-0 text-body-s font-medium text-link-alt hover:underline"
        >
          See more
        </Link>
      }
    >
      {query.isPending ? (
        <div className="flex gap-3 overflow-hidden">
          {[0, 1, 2, 3].map((index) => (
            <Skeleton
              key={index}
              className="h-[155px] w-[140px] shrink-0 md:w-[calc((100%-32px)/3)] lg:w-auto lg:flex-1"
            />
          ))}
        </div>
      ) : null}

      {!query.isPending && failed ? (
        <SectionError
          label="most active stocks"
          message="Most active stocks are unavailable right now."
          onRetry={() => query.refetch()}
        />
      ) : null}

      {!query.isPending && !failed && items.length === 0 ? (
        <p className="rounded-lg border border-default bg-surface px-5 py-8 text-center text-body text-secondary">
          No active stocks to show right now.
        </p>
      ) : null}

      {!query.isPending && !failed && items.length > 0 ? (
        <div className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-1 md:mx-0 md:gap-4 md:px-0 lg:grid lg:grid-cols-4 lg:overflow-visible">
          {items.map((item) => (
            <StockCard
              key={item.instrumentId ?? item.symbol}
              item={item}
              className="w-[140px] shrink-0 snap-start md:w-[calc((100%-32px)/3)] lg:w-auto"
            />
          ))}
        </div>
      ) : null}
    </Section>
  );
}

function TopMoversSection() {
  const [tab, setTab] = useState('gainers');
  const query = useMovers(tab, 10, { sparkline: true });
  const items = query.data ?? [];
  const failed = query.isError || query.isRefetchError;

  return (
    <Section
      id="top-movers"
      title="Top movers today"
      action={
        <Link
          to="/stocks"
          className="shrink-0 text-body-s font-medium text-link-alt hover:underline"
        >
          See all stocks
        </Link>
      }
    >
      <div className="flex gap-2 overflow-x-auto pb-1">
        {MOVER_TABS.map((option) => (
          <FilterPill
            key={option.type}
            selected={tab === option.type}
            onClick={() => setTab(option.type)}
          >
            {option.label}
          </FilterPill>
        ))}
      </div>

      {query.isPending ? (
        <div role="status" className="space-y-2">
          <span className="sr-only">Loading movers…</span>
          {[0, 1, 2, 3, 4, 5].map((row) => (
            <Skeleton key={row} className="h-16 w-full" />
          ))}
        </div>
      ) : null}

      {!query.isPending && failed ? (
        <SectionError
          label="top movers"
          message="Movers are unavailable right now."
          onRetry={() => query.refetch()}
        />
      ) : null}

      {!query.isPending && !failed && items.length === 0 ? (
        <p className="rounded-lg border border-default bg-surface px-5 py-8 text-center text-body text-secondary">
          No movers to show right now.
        </p>
      ) : null}

      {!query.isPending && !failed && items.length > 0 ? (
        <MoversTable
          items={items}
          caption={`${MOVER_TABS.find((t) => t.type === tab)?.label} today`}
        />
      ) : null}
    </Section>
  );
}

function SectorsSection() {
  const query = useSectors();
  const items = query.data ?? [];
  const failed = query.isError || query.isRefetchError;

  return (
    <Section id="sectors" title="Sectors trending today">
      {query.isPending ? (
        <div role="status" className="space-y-2">
          <span className="sr-only">Loading sectors…</span>
          {[0, 1, 2, 3, 4].map((row) => (
            <Skeleton key={row} className="h-[62px] w-full" />
          ))}
        </div>
      ) : null}

      {!query.isPending && failed ? (
        <SectionError
          label="sectors"
          message="Sector performance is unavailable right now."
          onRetry={() => query.refetch()}
        />
      ) : null}

      {!query.isPending && !failed && items.length === 0 ? (
        <p className="rounded-lg border border-default bg-surface px-5 py-8 text-center text-body text-secondary">
          No sector data yet.
        </p>
      ) : null}

      {!query.isPending && !failed && items.length > 0 ? <SectorTable sectors={items} /> : null}
    </Section>
  );
}

/**
 * Explore: most active stocks, top movers and sector performance, plus the
 * investments and tools rail. Each section owns its own query and failure
 * state, so one outage never blanks the page.
 */
export default function Explore() {
  useDocumentTitle('Explore');

  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,681px)_327px] lg:gap-7">
      <aside className="min-w-0 space-y-6 lg:col-start-2 lg:row-start-1 lg:sticky lg:top-[88px] lg:self-start">
        <InvestmentsSummaryCard />
        <ProductsToolsList />
        <MarketStatusCard />
      </aside>

      <div className="min-w-0 space-y-10 lg:col-start-1 lg:row-start-1 lg:space-y-12">
        <MostActiveSection />
        <TopMoversSection />
        <SectorsSection />
      </div>
    </div>
  );
}
