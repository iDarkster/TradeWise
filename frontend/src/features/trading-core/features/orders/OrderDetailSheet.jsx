import { Amount } from '../../components/ui/Amount.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { SideBadge, StatusBadge } from '../../components/ui/Badges.jsx';
import { Sheet } from '../../components/ui/Sheet.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { ChargeBreakdown } from '../../components/market/ChargeBreakdown.jsx';
import { formatNumber, formatPrice } from '../../lib/format.js';
import { orderReasonLabel, orderStatusLabel, orderTypeLabel } from '../../lib/trading.js';
import { formatDateTimeIST } from '../../lib/wallet.js';
import { useOrder } from '../../hooks/trading/index.js';

function Row({ label, children, strong = false }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1.5">
      <span className="text-body-s text-secondary">{label}</span>
      <span
        className={
          strong
            ? 'text-right text-body font-semibold tabular-nums text-primary'
            : 'text-right text-body-s tabular-nums text-primary'
        }
      >
        {children}
      </span>
    </div>
  );
}

function timelineFor(order) {
  const steps = [{ label: 'Placed', at: order.placedAt }];
  if (order.status === 'EXECUTED') {
    steps.push({
      label: 'Executed',
      at: order.executedAt,
      detail: order.executionPrice ? `at ${formatPrice(order.executionPrice)}` : null,
    });
  } else if (order.status === 'CANCELLED') {
    steps.push({
      label: order.statusReason === 'EXPIRED' ? 'Expired' : 'Cancelled',
      at: order.cancelledAt,
      detail: orderReasonLabel(order.statusReason),
    });
  } else if (order.status === 'REJECTED') {
    steps.push({
      label: 'Rejected',
      at: order.rejectedAt,
      detail: orderReasonLabel(order.statusReason),
    });
  } else {
    steps.push({
      label: 'Waiting to execute',
      at: null,
      detail: `Valid until ${formatDateTimeIST(order.validUntil)}`,
    });
  }
  return steps;
}

/** One order with its stored execution snapshot (charges, P&L). */
export function OrderDetailSheet({ orderId, open, onClose }) {
  const query = useOrder(orderId, { enabled: open && Boolean(orderId) });
  const order = query.data;
  const trade = order?.trade ?? null;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={order ? (order.instrument?.name ?? 'Order') : 'Order'}
      label="Order details"
      width="md"
    >
      {query.isPending ? (
        <div role="status" className="space-y-3">
          <span className="sr-only">Loading order…</span>
          <Skeleton className="h-6 w-40" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
      ) : null}

      {query.isError ? (
        <div role="alert" className="space-y-3">
          <p className="text-body text-secondary">
            {query.error?.status === 404
              ? 'This order could not be found.'
              : 'The order could not be loaded.'}
          </p>
          {query.error?.status !== 404 ? (
            <Button variant="outline" size="sm" onClick={() => query.refetch()}>
              Retry
            </Button>
          ) : null}
        </div>
      ) : null}

      {order ? (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            <SideBadge side={order.side} />
            <StatusBadge status={order.status} />
            <span className="text-body-s text-secondary">{orderTypeLabel(order)}</span>
          </div>

          <ol className="space-y-2 border-l border-divider pl-4">
            {timelineFor(order).map((step) => (
              <li key={step.label} className="relative">
                <span
                  aria-hidden="true"
                  className="absolute -left-[21px] top-1.5 h-2 w-2 rounded-full bg-brand"
                />
                <p className="text-body-s font-medium text-primary">{step.label}</p>
                <p className="text-caption text-secondary">
                  {step.at ? formatDateTimeIST(step.at) : null}
                  {step.at && step.detail ? ' · ' : null}
                  {step.detail ?? null}
                </p>
              </li>
            ))}
          </ol>

          <dl className="divide-y divide-divider border-y border-divider">
            <Row label="Quantity">{formatNumber(order.quantity)}</Row>
            {order.orderType === 'LIMIT' ? (
              <Row label="Limit price">{formatPrice(order.limitPrice)}</Row>
            ) : (
              <Row label="Order type">Market</Row>
            )}
            <Row label="Status">{orderStatusLabel(order.status)}</Row>
            {order.statusReason ? (
              <Row label="Reason">{orderReasonLabel(order.statusReason)}</Row>
            ) : null}
            <Row label="Reservation">
              {order.reservationState === 'HELD'
                ? order.side === 'BUY'
                  ? 'Funds reserved'
                  : 'Shares reserved'
                : 'None'}
            </Row>
            {order.reservedAmount && Number(order.reservedAmount) > 0 ? (
              <Row label="Reserved amount">
                <Amount value={order.reservedAmount} />
              </Row>
            ) : null}
            {order.reservedQuantity > 0 ? (
              <Row label="Reserved shares">{formatNumber(order.reservedQuantity)}</Row>
            ) : null}
            <Row label="Valid until">{formatDateTimeIST(order.validUntil)}</Row>
          </dl>

          {trade ? (
            <div className="space-y-4">
              <h3 className="text-body-l font-semibold text-primary">Execution</h3>
              <dl className="divide-y divide-divider border-y border-divider">
                <Row label="Executed price">{formatPrice(trade.price)}</Row>
                <Row label="Price as of">
                  {trade.priceAsOf ? formatDateTimeIST(trade.priceAsOf) : '—'}
                </Row>
                <Row label="Turnover">
                  <Amount value={trade.turnover} />
                </Row>
                <Row label="Net amount" strong>
                  <Amount value={trade.netAmount} />
                </Row>
              </dl>

              {trade.charges?.length ? (
                <div>
                  <ChargeBreakdown
                    estimate={{
                      side: trade.side,
                      turnover: trade.turnover,
                      charges: trade.charges,
                      totalCharges: trade.totalCharges,
                      ...(trade.side === 'BUY'
                        ? { netPayable: trade.netAmount }
                        : { netProceeds: trade.netAmount }),
                      schedule: trade.chargeSchedule,
                      warnings: [],
                    }}
                  />
                  <p className="mt-2 text-caption text-muted">
                    Charge schedule v{trade.chargeSchedule?.version ?? '—'}
                  </p>
                </div>
              ) : null}

              {trade.executedWhileMarketClosed ? (
                <p className="inline-flex rounded-pill bg-surface-2 px-3 py-1 text-caption text-secondary">
                  Executed while market closed
                </p>
              ) : null}

              {trade.side === 'SELL' ? (
                <div>
                  <h3 className="text-body-l font-semibold text-primary">Profit &amp; loss</h3>
                  <dl className="mt-2 divide-y divide-divider border-y border-divider">
                    <Row label="Cost basis">
                      <Amount value={trade.costBasis} />
                    </Row>
                    <Row label="Buy charges allocated">
                      <Amount value={trade.allocatedBuyCharges} />
                    </Row>
                    <Row label="Gross P&L">
                      <Amount value={trade.grossPnl} signed tone="auto" />
                    </Row>
                    <Row label="Net P&L" strong>
                      <Amount value={trade.netPnl} signed tone="auto" />
                    </Row>
                  </dl>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </Sheet>
  );
}
