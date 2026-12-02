import { Link } from 'react-router-dom';
import { Amount } from '../../components/ui/Amount.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { MetricCard } from '../../components/ui/MetricCard.jsx';
import { PnlCell } from '../../components/ui/PnlCell.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { ValueVisibilityToggle } from '../../components/ui/ValueVisibilityToggle.jsx';
import { formatPercent } from '../../lib/format.js';
import { usePositionsSummary } from '../../hooks/trading/index.js';

function SummarySkeleton() {
  return (
    <div role="status" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <span className="sr-only">Loading your position summary…</span>
      {[0, 1, 2, 3].map((item) => (
        <Skeleton key={item} className="h-[88px] w-full" rounded="rounded-lg" />
      ))}
    </div>
  );
}

/** Four lifecycle metrics above the Positions tabs. */
export function PositionsSummaryStrip() {
  const query = usePositionsSummary();
  const data = query.data;

  return (
    <section aria-label="Position summary" className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-h4 text-primary">Overview</h2>
        <div className="flex items-center gap-2">
          <ValueVisibilityToggle />
          <Link to="/portfolio/analysis">
            <Button variant="outline" size="sm">
              View analysis
            </Button>
          </Link>
        </div>
      </div>

      {query.isPending ? <SummarySkeleton /> : null}

      {query.isError ? (
        <div role="alert" className="rounded-lg border border-default bg-surface p-5">
          <p className="text-body text-secondary">Your position summary could not be loaded.</p>
          <Button variant="outline" size="sm" className="mt-3" onClick={() => query.refetch()}>
            Retry
          </Button>
        </div>
      ) : null}

      {data ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard label="Open positions" value={data.openCount} />
          <MetricCard label="Closed positions" value={data.closedCount} />
          <MetricCard
            label="Win rate"
            value={data.winRatePercent === null ? '—' : formatPercent(data.winRatePercent)}
            caption={
              data.closedCount > 0
                ? `${data.closedWinners} of ${data.closedCount} closed positions were profitable`
                : 'No closed positions yet'
            }
          />
          <MetricCard
            label="Total realised P&L"
            value={<PnlCell value={data.totalRealizedPnl} showPercent={false} />}
            caption={
              data.closedLosers > 0
                ? `${data.closedLosers} losing ${data.closedLosers === 1 ? 'position' : 'positions'}`
                : undefined
            }
          />
        </div>
      ) : null}

      {data?.best || data?.worst ? (
        <div className="flex flex-wrap gap-x-6 gap-y-1 text-body-s text-secondary">
          {data.best ? (
            <span>
              Best: <span className="font-medium text-primary">{data.best.instrument.symbol}</span>{' '}
              <Amount value={data.best.realizedPnl} signed tone="auto" />
            </span>
          ) : null}
          {data.worst ? (
            <span>
              Weakest:{' '}
              <span className="font-medium text-primary">{data.worst.instrument.symbol}</span>{' '}
              <Amount value={data.worst.realizedPnl} signed tone="auto" />
            </span>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
