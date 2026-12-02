import { Link } from 'react-router-dom';
import { Amount } from '../../components/ui/Amount.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Card } from '../../components/ui/Card.jsx';
import { IconButton } from '../../components/ui/IconButton.jsx';
import { LineChartIcon } from '../../components/ui/icons.jsx';
import { Popover } from '../../components/ui/Popover.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { ValueVisibilityToggle } from '../../components/ui/ValueVisibilityToggle.jsx';
import { formatPercent } from '../../lib/format.js';
import { formatDateTimeIST } from '../../lib/wallet.js';
import { usePortfolioSummary } from '../../hooks/usePortfolioSummary.js';

function Metric({ label, amount, percent }) {
  return (
    <div className="min-w-0">
      <p className="text-body-s text-secondary">{label}</p>
      <p className="mt-1 truncate text-body font-semibold tabular-nums">
        <Amount value={amount} signed tone="auto" />
      </p>
      {percent ? (
        <p className="text-caption tabular-nums text-secondary">({formatPercent(percent)})</p>
      ) : null}
    </div>
  );
}

/** Holdings header: value, three metrics, realised P&L and freshness. */
export function PortfolioSummaryCard() {
  const summary = usePortfolioSummary();

  return (
    <Card variant="tinted" className="rounded-lg p-5 sm:p-6">
      <div className="flex items-start justify-between gap-4">
        <p className="text-overline uppercase tracking-[0.12em] text-muted">
          Holdings{summary.data?.holdingsCount ? ` (${summary.data.holdingsCount})` : ''}
        </p>
        <div className="flex items-center gap-2">
          <ValueVisibilityToggle />
          <Link to="/portfolio/analysis">
            <Button variant="outline" size="md" className="gap-1.5">
              <LineChartIcon className="h-4 w-4" />
              Analyse
            </Button>
          </Link>
          <Popover
            align="end"
            label="Holdings options"
            trigger={
              <IconButton label="Holdings options" size="sm">
                <span aria-hidden="true" className="text-body font-semibold">
                  ⋮
                </span>
              </IconButton>
            }
          >
            <button
              type="button"
              onClick={() => summary.refetch?.()}
              className="flex w-full items-center rounded-xs px-2 py-2 text-left text-body text-primary hover:bg-hover"
            >
              Refresh
            </button>
          </Popover>
        </div>
      </div>

      {summary.status === 'loading' ? (
        <div role="status" className="mt-2 space-y-4">
          <span className="sr-only">Loading your holdings summary…</span>
          <Skeleton className="h-9 w-48" />
          <Skeleton className="h-16 w-full" />
        </div>
      ) : null}

      {summary.status === 'error' ? (
        <div role="alert" className="mt-3">
          <p className="text-body text-secondary">Your holdings summary could not be loaded.</p>
          <Button variant="outline" size="sm" className="mt-3" onClick={() => summary.refetch?.()}>
            Retry
          </Button>
        </div>
      ) : null}

      {summary.status === 'success' && summary.data ? (
        <>
          <p className="mt-1 text-[28px] font-semibold leading-9 tabular-nums text-primary">
            <Amount value={summary.data.currentValue} />
          </p>
          <p className="mt-0.5 text-body-s text-secondary">Current value</p>

          <div className="mt-5 border-t border-dashed border-divider-dashed pt-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="min-w-0">
                <p className="text-body-s text-secondary">Invested value</p>
                <p className="mt-1 truncate text-body font-semibold tabular-nums text-primary">
                  <Amount value={summary.data.investedValue} tone="neutral" />
                </p>
              </div>
              <Metric
                label="1D returns"
                amount={summary.data.oneDayReturn}
                percent={summary.data.oneDayReturnPercent}
              />
              <Metric
                label="Total returns"
                amount={summary.data.totalReturn}
                percent={summary.data.totalReturnPercent}
              />
            </div>
          </div>

          <p className="mt-4 text-caption text-secondary">
            Realised P&amp;L: <Amount value={summary.data.realizedPnl} signed tone="auto" /> ·
            Charges paid: <Amount value={summary.data.totalChargesPaid} tone="muted" />
          </p>

          {summary.data.isStale || summary.data.incompleteValuation ? (
            <p
              role="status"
              className="mt-3 rounded-md border border-warning bg-surface-2 p-3 text-body-s text-primary"
            >
              Some prices are delayed or unavailable, so totals may be incomplete.
              {summary.data.asOf ? ` ${formatDateTimeIST(summary.data.asOf)}` : ''}
            </p>
          ) : null}
        </>
      ) : null}
    </Card>
  );
}
