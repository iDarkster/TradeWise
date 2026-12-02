import { Link } from 'react-router-dom';
import { usePortfolioSummary } from '../../hooks/usePortfolioSummary.js';
import { useWallet } from '../../hooks/wallet/index.js';
import { Amount } from '../ui/Amount.jsx';
import { Button } from '../ui/Button.jsx';
import { Card } from '../ui/Card.jsx';
import { Skeleton } from '../ui/Skeleton.jsx';
import { formatPercent } from '../../lib/format.js';

function ReturnRow({ label, value, percent }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1">
      <span className="text-body text-secondary">{label}</span>
      <span className="text-body font-medium tabular-nums">
        <Amount value={value} signed tone="auto" />
        {percent ? (
          <span className="ml-1 text-body-s text-secondary">({formatPercent(percent)})</span>
        ) : null}
      </span>
    </div>
  );
}

/**
 * Right-rail investments card fed by GET /api/portfolio/summary.
 * With no holdings it keeps the honest "not invested yet" empty state.
 */
export function InvestmentsSummaryCard({ onExplore, loading = false }) {
  const summary = usePortfolioSummary();
  const wallet = useWallet();
  const walletFailed = wallet.isError || wallet.isRefetchError;

  const scrollToMovers = () => {
    if (onExplore) {
      onExplore();
      return;
    }
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    document
      .getElementById('top-movers')
      ?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  };

  const isLoading = loading || summary.status === 'loading';

  return (
    <Card variant="tinted" className="rounded-lg p-5 sm:p-6">
      <h2 className="text-h4 text-primary">Your investments</h2>

      {isLoading ? (
        <div role="status" className="mt-3 space-y-2">
          <span className="sr-only">Loading your investments…</span>
          <Skeleton className="h-8 w-32" />
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-4 w-28" />
        </div>
      ) : null}

      {!isLoading && summary.status === 'error' ? (
        <div role="alert" className="mt-3">
          <p className="text-body text-secondary">Your investments could not be loaded.</p>
          <Button variant="outline" size="sm" className="mt-3" onClick={() => summary.refetch?.()}>
            Retry
          </Button>
        </div>
      ) : null}

      {!isLoading && summary.status === 'empty' ? (
        <>
          <p className="mt-2 text-body text-secondary">
            You haven&apos;t invested yet. Practise with virtual money and build your portfolio.
          </p>
          <Button variant="tint" size="md" className="mt-4" onClick={scrollToMovers}>
            Explore stocks
          </Button>
          {!walletFailed && wallet.data ? (
            <p className="mt-3 text-body-s text-secondary">
              Virtual balance: <Amount value={wallet.data.availableBalance} /> available
            </p>
          ) : null}
        </>
      ) : null}

      {!isLoading && summary.status === 'success' && summary.data ? (
        <div className="mt-3">
          <p className="text-caption uppercase tracking-[0.12em] text-muted">Current value</p>
          <p className="mt-1 text-[28px] font-semibold leading-9 tabular-nums text-primary">
            <Amount value={summary.data.currentValue} tone="neutral" />
          </p>
          <div className="mt-3 divide-y divide-divider">
            <ReturnRow
              label="1D returns"
              value={summary.data.oneDayReturn}
              percent={summary.data.oneDayReturnPercent}
            />
            <ReturnRow
              label="Total returns"
              value={summary.data.totalReturn}
              percent={summary.data.totalReturnPercent}
            />
            <div className="flex items-baseline justify-between gap-4 py-2">
              <span className="text-body text-secondary">Invested</span>
              <span className="text-body font-medium tabular-nums text-primary">
                <Amount value={summary.data.investedValue} tone="neutral" />
              </span>
            </div>
          </div>
          <Link
            to="/holdings"
            className="mt-3 inline-block text-body-s font-medium text-link-alt hover:underline"
          >
            View holdings
          </Link>
        </div>
      ) : null}
    </Card>
  );
}
