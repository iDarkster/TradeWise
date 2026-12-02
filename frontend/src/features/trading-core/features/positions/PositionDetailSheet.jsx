import { Amount } from '../../components/ui/Amount.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { PositionStatusBadge, SideBadge } from '../../components/ui/Badges.jsx';
import { InstrumentLogo } from '../../components/ui/InstrumentLogo.jsx';
import { Sheet } from '../../components/ui/Sheet.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { ChargeBreakdown } from '../../components/market/ChargeBreakdown.jsx';
import { addDecimal } from '../../lib/decimal.js';
import { formatNumber, formatPrice } from '../../lib/format.js';
import { formatHoldingPeriod } from '../../lib/holdingPeriod.js';
import { PercentValue } from '../../components/ui/PnlCell.jsx';
import { formatDateTimeIST } from '../../lib/wallet.js';
import { usePosition } from '../../hooks/trading/index.js';

function Figure({ label, children }) {
  return (
    <div className="min-w-0">
      <dt className="text-body-s text-secondary">{label}</dt>
      <dd className="mt-0.5 truncate text-body tabular-nums text-primary">{children}</dd>
    </div>
  );
}

function TradeTimeline({ trades, onViewOrder }) {
  return (
    <ol className="space-y-3">
      {trades.map((trade) => {
        const estimate = {
          side: trade.side,
          turnover: trade.turnover,
          charges: trade.charges,
          totalCharges: trade.totalCharges,
          ...(trade.side === 'BUY'
            ? { netPayable: trade.netAmount }
            : { netProceeds: trade.netAmount }),
          schedule: trade.chargeSchedule,
          warnings: [],
        };

        return (
          <li key={trade.id} className="rounded-md border border-divider p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-2">
                <SideBadge side={trade.side} />
                <span className="text-body font-medium text-primary">
                  {formatNumber(trade.quantity)} @{' '}
                  {formatPrice(trade.price, { showCurrency: false })}
                </span>
              </span>
              <span className="text-body-s tabular-nums text-primary">
                <Amount value={trade.netAmount} tone="neutral" />
              </span>
            </div>

            <p className="mt-1 flex flex-wrap items-center gap-2 text-caption text-secondary">
              <span>{formatDateTimeIST(trade.executedAt)}</span>
              {trade.executedWhileMarketClosed ? (
                <span className="inline-flex rounded-pill bg-surface-2 px-2 py-0.5 text-caption">
                  Market closed
                </span>
              ) : null}
            </p>

            {trade.charges?.length ? (
              <details className="mt-2">
                <summary className="cursor-pointer text-caption font-medium text-link-alt">
                  Charges · <Amount value={trade.totalCharges} tone="muted" />
                </summary>
                <div className="mt-2">
                  <ChargeBreakdown estimate={estimate} />
                </div>
              </details>
            ) : null}

            <button
              type="button"
              onClick={() => onViewOrder?.(trade.orderId)}
              className="mt-2 text-caption font-medium text-link-alt hover:underline"
            >
              View order
            </button>
          </li>
        );
      })}
    </ol>
  );
}

/** One position: figures, a plain-language P&L explanation and its trades. */
export function PositionDetailSheet({ positionId, open, onClose, onViewOrder }) {
  const query = usePosition(positionId, { enabled: open && Boolean(positionId) });
  const position = query.data?.position;
  const trades = query.data?.trades ?? [];

  const totalCharges = position ? addDecimal(position.buyCharges, position.sellCharges) : null;
  const closed = position?.status === 'CLOSED';

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={position ? (position.instrument?.name ?? 'Position') : 'Position'}
      label="Position details"
      width="wide"
    >
      {query.isPending ? (
        <div role="status" className="space-y-3">
          <span className="sr-only">Loading position…</span>
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : null}

      {query.isError ? (
        <div role="alert" className="space-y-3">
          <p className="text-body text-secondary">
            {query.error?.status === 404
              ? 'This position could not be found.'
              : 'The position could not be loaded.'}
          </p>
          {query.error?.status !== 404 ? (
            <Button variant="outline" size="sm" onClick={() => query.refetch()}>
              Retry
            </Button>
          ) : null}
        </div>
      ) : null}

      {position ? (
        <div className="space-y-5">
          <div className="flex items-center gap-3">
            <InstrumentLogo symbol={position.instrument?.symbol} logoUrl={position.instrument?.logoUrl} size={40} />
            <div className="min-w-0">
              <p className="truncate text-body font-semibold text-primary">
                {position.instrument?.name ?? position.instrument?.symbol}
              </p>
              <p className="flex items-center gap-2 text-caption text-secondary">
                <span>
                  {position.instrument?.symbol} · {position.instrument?.exchange}
                </span>
                <PositionStatusBadge status={position.status} />
              </p>
            </div>
          </div>

          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-y border-divider py-4">
            <Figure label="Opened">{formatDateTimeIST(position.openedAt)}</Figure>
            <Figure label="Closed">
              {closed ? formatDateTimeIST(position.closedAt) : 'Still open'}
            </Figure>
            <Figure label="Holding period">{formatHoldingPeriod(position.holdingDays)}</Figure>
            <Figure label="Remaining quantity">{formatNumber(position.remainingQuantity)}</Figure>
            <Figure label="Bought">{formatNumber(position.boughtQuantity)}</Figure>
            <Figure label="Sold">{formatNumber(position.soldQuantity)}</Figure>
            <Figure label="Buy value">
              <Amount value={position.buyValue} tone="neutral" />
            </Figure>
            <Figure label="Sell value">
              <Amount value={position.sellValue} tone="neutral" />
            </Figure>
            <Figure label="Buy charges">
              <Amount value={position.buyCharges} tone="muted" />
            </Figure>
            <Figure label="Sell charges">
              <Amount value={position.sellCharges} tone="muted" />
            </Figure>
            <Figure label="Gross realised P&L">
              <Amount value={position.grossRealizedPnl} signed tone="auto" />
            </Figure>
            <Figure label="Net realised P&L">
              <span className="font-semibold">
                <Amount value={position.realizedPnl} signed tone="auto" />
              </span>
            </Figure>
            {closed ? (
              <Figure label="Return">
                <PercentValue value={position.returnPercent} />
              </Figure>
            ) : null}
          </dl>

          <div className="rounded-md border border-divider bg-surface-2 p-3 text-body-s text-secondary">
            <p>
              Net P&amp;L = what you received from selling − what you paid for the shares − all
              charges.
            </p>
            {closed ? (
              <p className="mt-1 flex flex-wrap items-baseline gap-1 text-primary">
                <Amount value={position.sellValue} tone="neutral" /> −{' '}
                <Amount value={position.buyValue} tone="neutral" /> −{' '}
                <Amount value={totalCharges} tone="muted" /> ={' '}
                <Amount value={position.realizedPnl} signed tone="auto" />
              </p>
            ) : (
              <p className="mt-1 text-primary">
                This position is still open, so P&amp;L is only realised when you sell.
              </p>
            )}
          </div>

          <div>
            <h3 className="text-body-l font-semibold text-primary">Trades</h3>
            <p className="mb-3 mt-0.5 text-caption text-secondary">
              Every buy and sell in this round trip, oldest first.
            </p>
            {trades.length === 0 ? (
              <p className="text-body-s text-secondary">No trades recorded for this position.</p>
            ) : (
              <TradeTimeline trades={trades} onViewOrder={onViewOrder} />
            )}
          </div>
        </div>
      ) : null}
    </Sheet>
  );
}
