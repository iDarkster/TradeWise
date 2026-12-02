import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Amount } from '../components/ui/Amount.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Card } from '../components/ui/Card.jsx';
import { EmptyState } from '../components/ui/EmptyState.jsx';
import { InstrumentLogo } from '../components/ui/InstrumentLogo.jsx';
import { PnlCell } from '../components/ui/PnlCell.jsx';
import { SegmentedTabs } from '../components/ui/SegmentedTabs.jsx';
import { Skeleton } from '../components/ui/Skeleton.jsx';
import { ValueVisibilityToggle } from '../components/ui/ValueVisibilityToggle.jsx';
import { DonutChart } from '../components/charts/DonutChart.jsx';
import { ArrowLeftIcon, CheckIcon } from '../components/ui/icons.jsx';
import { formatDateTimeIST } from '../lib/wallet.js';
import { formatPercent } from '../lib/format.js';
import { compareDecimal, percentOf, subtractDecimal } from '../lib/decimal.js';
import { instrumentPath } from '../lib/instrumentPath.js';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';
import { usePortfolioAllocation, usePortfolioAnalysis } from '../hooks/trading/index.js';

const ALLOCATION_VIEWS = [
  { value: 'stock', label: 'By stock' },
  { value: 'sector', label: 'By sector' },
];

const SERIES_BG = [
  'bg-chart-1',
  'bg-chart-2',
  'bg-chart-3',
  'bg-chart-4',
  'bg-chart-5',
  'bg-chart-6',
  'bg-chart-7',
  'bg-chart-8',
];

function SectionCard({ title, action, children, className }) {
  return (
    <Card className={className}>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-h4 text-primary">{title}</h2>
        {action}
      </div>
      {children}
    </Card>
  );
}

function ErrorBlock({ message, onRetry }) {
  return (
    <div role="alert">
      <p className="text-body text-secondary">{message}</p>
      <Button variant="outline" size="sm" className="mt-3" onClick={onRetry}>
        Retry
      </Button>
    </div>
  );
}

function StaleBanner({ data }) {
  if (!data?.isStale && !data?.incompleteValuation) return null;
  return (
    <p
      role="status"
      className="rounded-md border border-warning bg-surface-2 p-3 text-body-s text-primary"
    >
      Some prices are delayed or unavailable, so totals may be incomplete.
      {data?.asOf ? ` ${formatDateTimeIST(data.asOf)}` : ''}
    </p>
  );
}

function AllocationCard({ analysis }) {
  const [view, setView] = useState('stock');
  const query = usePortfolioAllocation();
  const data = query.data;

  if (query.isPending) {
    return (
      <SectionCard title="Allocation">
        <div role="status" className="flex flex-col gap-5 sm:flex-row sm:items-center">
          <span className="sr-only">Loading allocation…</span>
          <Skeleton className="mx-auto h-[180px] w-[180px] rounded-full" rounded="rounded-full" />
          <div className="flex-1 space-y-2">
            {[0, 1, 2, 3].map((row) => (
              <Skeleton key={row} className="h-5 w-full" />
            ))}
          </div>
        </div>
      </SectionCard>
    );
  }

  if (query.isError) {
    return (
      <SectionCard title="Allocation">
        <ErrorBlock
          message="Your allocation could not be loaded."
          onRetry={() => query.refetch()}
        />
      </SectionCard>
    );
  }

  const holdings = data?.byHolding ?? [];
  const empty = holdings.length === 0;

  const stockSlices = [
    ...holdings.map((item) => ({
      id: item.instrumentId,
      label: item.symbol,
      value: item.value,
      weightPercent: item.weightPercent,
    })),
    {
      id: 'cash',
      label: 'Cash (virtual funds)',
      value: data?.cash?.value ?? '0.0000',
      weightPercent: data?.cash?.weightPercent ?? '0.00',
    },
  ];

  const sectorSlices = [
    ...(data?.bySector ?? []).map((item) => ({
      id: item.sector,
      label: item.sector,
      value: item.value,
      weightPercent: item.weightPercent,
    })),
    {
      id: 'cash',
      label: 'Cash (virtual funds)',
      value: data?.cash?.value ?? '0.0000',
      weightPercent: data?.cash?.weightPercent ?? '0.00',
    },
  ];

  return (
    <SectionCard
      title="Allocation"
      action={
        <SegmentedTabs
          items={ALLOCATION_VIEWS}
          value={view}
          onChange={setView}
          ariaLabel="Allocation view"
        />
      }
    >
      {empty ? (
        <EmptyState
          title="Nothing to analyse yet"
          description="Buy a stock to see your allocation."
          action={
            <Link to="/explore">
              <Button variant="primary" size="sm">
                Explore stocks
              </Button>
            </Link>
          }
        />
      ) : (
        <DonutChart
          slices={view === 'stock' ? stockSlices : sectorSlices}
          centerLabel="Net worth"
          centerValue={analysis?.netWorth ?? null}
        />
      )}
    </SectionCard>
  );
}

function PerformanceRow({ label, children, strong = false }) {
  return (
    <div
      className={
        strong
          ? 'flex items-baseline justify-between gap-4 rounded-md bg-surface-2 px-3 py-2.5'
          : 'flex items-baseline justify-between gap-4 py-1.5'
      }
    >
      <span
        className={strong ? 'text-body font-semibold text-primary' : 'text-body text-secondary'}
      >
        {label}
      </span>
      <span
        className={
          strong
            ? 'text-right text-body font-semibold tabular-nums text-primary'
            : 'text-right text-body tabular-nums text-primary'
        }
      >
        {children}
      </span>
    </div>
  );
}

function PerformanceCard({ query }) {
  const data = query.data;

  if (query.isPending) {
    return (
      <SectionCard title="Performance">
        <div role="status" className="space-y-2">
          <span className="sr-only">Loading performance…</span>
          {[0, 1, 2, 3, 4, 5, 6].map((row) => (
            <Skeleton key={row} className="h-5 w-full" />
          ))}
        </div>
      </SectionCard>
    );
  }

  if (query.isError) {
    return (
      <SectionCard title="Performance">
        <ErrorBlock
          message="Your performance could not be loaded."
          onRetry={() => query.refetch()}
        />
      </SectionCard>
    );
  }

  const identityGap =
    data && data.netWorth !== null && data.startingCapital !== null
      ? subtractDecimal(data.netWorth, data.startingCapital)
      : null;
  const matches =
    identityGap !== null &&
    data.totalPnlAfterCharges !== null &&
    compareDecimal(identityGap, data.totalPnlAfterCharges) === 0 &&
    !data.incompleteValuation;

  return (
    <SectionCard title="Performance">
      <div className="divide-y divide-divider">
        <PerformanceRow label="Starting capital">
          <Amount value={data.startingCapital} tone="neutral" />
        </PerformanceRow>
        <PerformanceRow label="Invested value">
          <Amount value={data.investedAmount} tone="neutral" />
        </PerformanceRow>
        <PerformanceRow label="Current value">
          <Amount value={data.currentValue} tone="neutral" />
        </PerformanceRow>
        <PerformanceRow label="Unrealised P&L">
          <PnlCell value={data.unrealizedPnl} showPercent={false} />
        </PerformanceRow>
        <PerformanceRow label="Realised P&L (net of charges)">
          <PnlCell value={data.realizedPnl} showPercent={false} />
        </PerformanceRow>
        <PerformanceRow label="Buy charges on shares you still hold">
          <Amount value={data.buyChargesOnHeldShares} tone="muted" />
        </PerformanceRow>
        <div className="pt-2">
          <PerformanceRow label="Total P&L after charges" strong>
            <PnlCell value={data.totalPnlAfterCharges} showPercent={false} />
          </PerformanceRow>
        </div>
      </div>

      <p className="mt-3 flex flex-wrap items-center gap-1.5 text-caption text-secondary">
        {matches ? (
          <span className="inline-flex items-center gap-1 font-medium text-success-text">
            <CheckIcon className="h-3.5 w-3.5" />
            <span className="sr-only">Identity verified.</span>
          </span>
        ) : null}
        Net worth − starting capital = total P&amp;L after charges
        {matches
          ? ` (${formatPercent(
              percentOf(data.totalPnlAfterCharges, data.startingCapital),
            )} on your starting capital).`
          : '.'}
      </p>
    </SectionCard>
  );
}

function ContributorList({ title, items }) {
  return (
    <div className="min-w-0">
      <h3 className="text-body-s font-medium text-secondary">{title}</h3>
      {items.length === 0 ? (
        <p className="mt-2 text-body-s text-muted">No priced holdings yet.</p>
      ) : (
        <ul className="mt-2 space-y-1">
          {items.map((item) => (
            <li key={item.instrument.id}>
              <Link
                to={instrumentPath(item.instrument)}
                className="flex items-center gap-2 rounded-xs px-1 py-1.5 hover:bg-hover"
              >
                <InstrumentLogo symbol={item.instrument.symbol} logoUrl={item.instrument.logoUrl} size={32} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-body-s font-medium text-primary">
                    {item.instrument.symbol}
                  </span>
                  <span className="block truncate text-caption text-muted">
                    {item.instrument.name}
                  </span>
                </span>
                <PnlCell
                  value={item.unrealizedPnl}
                  percent={item.unrealizedPnlPercent}
                  className="shrink-0"
                />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ContributorsCard({ query }) {
  if (query.isPending) {
    return (
      <SectionCard title="Top contributors">
        <div role="status" className="space-y-2">
          <span className="sr-only">Loading contributors…</span>
          {[0, 1, 2].map((row) => (
            <Skeleton key={row} className="h-10 w-full" />
          ))}
        </div>
      </SectionCard>
    );
  }

  if (query.isError) {
    return (
      <SectionCard title="Top contributors">
        <ErrorBlock message="Contributors could not be loaded." onRetry={() => query.refetch()} />
      </SectionCard>
    );
  }

  return (
    <SectionCard title="Top contributors">
      <div className="grid gap-5 sm:grid-cols-2">
        <ContributorList title="Best performers" items={query.data.contributors.top} />
        <ContributorList title="Weakest performers" items={query.data.contributors.bottom} />
      </div>
    </SectionCard>
  );
}

function ChargesCard({ query }) {
  if (query.isPending) {
    return (
      <SectionCard title="Charges you've paid">
        <div role="status" className="space-y-3">
          <span className="sr-only">Loading charges…</span>
          <Skeleton className="h-8 w-32" />
          {[0, 1, 2, 3].map((row) => (
            <Skeleton key={row} className="h-8 w-full" />
          ))}
        </div>
      </SectionCard>
    );
  }

  if (query.isError) {
    return (
      <SectionCard title="Charges you've paid">
        <ErrorBlock message="Your charges could not be loaded." onRetry={() => query.refetch()} />
      </SectionCard>
    );
  }

  const charges = query.data.charges;
  const hasTrades = charges.tradesCount > 0;

  return (
    <SectionCard title="Charges you've paid">
      {!hasTrades ? (
        <p className="text-body text-secondary">
          No charges yet. Every simulated trade shows its exact charges here.
        </p>
      ) : (
        <div className="space-y-4">
          <div>
            <p className="text-body-s text-secondary">Total charges</p>
            <p className="mt-0.5 text-h3 tabular-nums text-primary">
              <Amount value={charges.totalCharges} tone="neutral" />
            </p>
          </div>

          <dl className="space-y-1 text-body-s">
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-secondary">Traded value</dt>
              <dd className="tabular-nums text-primary">
                <Amount value={charges.tradedValue} tone="neutral" />
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-secondary">Charges as % of traded value</dt>
              <dd className="tabular-nums text-primary">
                {charges.chargesPercentOfTradedValue === null
                  ? '—'
                  : formatPercent(charges.chargesPercentOfTradedValue)}
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-secondary">Trades</dt>
              <dd className="tabular-nums text-primary">{charges.tradesCount}</dd>
            </div>
          </dl>

          <ul className="space-y-3" aria-label="Charges by component">
            {charges.byComponent.map((component, index) => {
              const share = percentOf(component.amount, charges.totalCharges);
              const width = Math.min(100, Math.max(0, Number(share) || 0));
              return (
                <li key={component.code}>
                  <div className="flex items-baseline justify-between gap-3 text-body-s">
                    <span className="min-w-0 truncate text-secondary">{component.label}</span>
                    <span className="shrink-0 tabular-nums text-primary">
                      <Amount value={component.amount} tone="neutral" />
                      <span className="ml-1 text-caption text-muted">
                        {share === null ? '' : `${share}%`}
                      </span>
                    </span>
                  </div>
                  <div
                    aria-hidden="true"
                    className="mt-1 h-1.5 overflow-hidden rounded-pill bg-surface-2"
                  >
                    <div
                      className={`h-full rounded-pill ${SERIES_BG[index % SERIES_BG.length]}`}
                      style={{ width: `${width}%` }}
                    />
                  </div>
                  <span className="sr-only">
                    {component.label} is {share === null ? 'unknown' : `${share}%`} of total
                    charges, amount {component.amount}.
                  </span>
                </li>
              );
            })}
          </ul>

          <p className="text-body-s text-secondary">
            Small orders pay a larger share in charges because of the minimum brokerage and flat
            depository (DP) charges.
          </p>
          <p className="text-caption text-muted">Total components sum to {charges.totalCharges}.</p>
        </div>
      )}
    </SectionCard>
  );
}

/** Portfolio analysis: allocation, performance identity, contributors and charges. */
export default function PortfolioAnalysis() {
  useDocumentTitle('Portfolio analysis');
  const analysisQuery = usePortfolioAnalysis();

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <Link
          to="/holdings"
          className="inline-flex items-center gap-1 text-body-s font-medium text-link-alt hover:underline"
        >
          <ArrowLeftIcon className="h-3.5 w-3.5" />
          Back to Holdings
        </Link>
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <h1 className="text-h1 text-primary">Portfolio analysis</h1>
            <p className="text-body text-secondary">
              How your virtual portfolio is allocated and where its P&amp;L and charges come from.
            </p>
          </div>
          <ValueVisibilityToggle />
        </div>
      </header>

      <StaleBanner data={analysisQuery.data} />

      <div className="grid gap-7 lg:grid-cols-[minmax(0,681px)_327px]">
        <div className="min-w-0 space-y-6">
          <AllocationCard analysis={analysisQuery.data} />
          <PerformanceCard query={analysisQuery} />
          <ContributorsCard query={analysisQuery} />
        </div>

        <aside className="min-w-0 space-y-6 lg:sticky lg:top-[88px] lg:self-start">
          <ChargesCard query={analysisQuery} />
          <Card className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-body font-medium text-primary">How are charges calculated?</p>
              <p className="mt-0.5 text-body-s text-secondary">
                See every component, rate and cap.
              </p>
            </div>
            <Link
              to="/charges"
              className="shrink-0 text-body-s font-medium text-link-alt hover:underline"
            >
              Learn more
            </Link>
          </Card>
        </aside>
      </div>
    </div>
  );
}
