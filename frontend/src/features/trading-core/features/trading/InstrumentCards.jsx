import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Amount } from '../../components/ui/Amount.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Card } from '../../components/ui/Card.jsx';
import { Modal } from '../../components/ui/Modal.jsx';
import { SideBadge } from '../../components/ui/Badges.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { PriceDelta } from '../../components/ui/PriceDelta.jsx';
import { formatNumber, formatPercent, formatPrice } from '../../lib/format.js';
import { orderTypeLabel } from '../../lib/trading.js';
import { formatDateTimeIST } from '../../lib/wallet.js';
import { invalidateAfterTrade, useCancelOrder, useOrders } from '../../hooks/trading/index.js';
import { useToast } from '../../providers/toast-context.js';

function Row({ label, children }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1">
      <span className="text-body-s text-secondary">{label}</span>
      <span className="text-right text-body-s font-medium tabular-nums text-primary">
        {children}
      </span>
    </div>
  );
}

/** The user's shares in this instrument, shown below the trade panel. */
export function YourPositionCard({ holding, onSell }) {
  if (!holding) return null;

  return (
    <Card>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-h4 text-primary">Your position</h2>
          <p className="mt-0.5 text-caption text-secondary">
            {formatNumber(holding.quantity)} {holding.quantity === 1 ? 'share' : 'shares'}
            {holding.reservedQuantity > 0 ? (
              <span className="ml-1 text-muted">
                ({formatNumber(holding.reservedQuantity)} reserved)
              </span>
            ) : null}
          </p>
        </div>
        {onSell ? (
          <Button variant="outline" size="sm" onClick={onSell}>
            Sell
          </Button>
        ) : null}
      </div>

      <div className="mt-3 divide-y divide-divider">
        <Row label="Avg price">{formatPrice(holding.avgPrice)}</Row>
        <Row label="Invested">
          <Amount value={holding.investedAmount} />
        </Row>
        <Row label="Current value">
          <Amount value={holding.currentValue} />
        </Row>
        <Row label="Unrealised P&L">
          <span className="inline-flex items-center gap-1">
            <Amount value={holding.unrealizedPnl} signed tone="auto" />
            {holding.unrealizedPnlPercent ? (
              <span className="text-caption text-secondary">
                ({formatPercent(holding.unrealizedPnlPercent)})
              </span>
            ) : null}
          </span>
        </Row>
        <Row label="1D change">
          {holding.dayChange === null ? (
            '—'
          ) : (
            <PriceDelta value={holding.dayChange} changePercent={holding.dayChangePercent} />
          )}
        </Row>
      </div>
    </Card>
  );
}

/** Compact pending-order list for one instrument, with cancel. */
export function InstrumentOpenOrders({ instrumentId }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const cancelMutation = useCancelOrder();
  const [cancelling, setCancelling] = useState(null);

  const query = useOrders(
    { instrumentId, status: ['PENDING'], pageSize: 50, poll: false },
    { enabled: Boolean(instrumentId) },
  );
  const orders = Array.isArray(query.data?.data) ? query.data.data : [];

  if (query.isPending) {
    return (
      <Card>
        <Skeleton className="h-5 w-40" />
        <Skeleton className="mt-3 h-16 w-full" />
      </Card>
    );
  }

  if (query.isError || orders.length === 0) return null;

  function cancel(order) {
    cancelMutation.mutate(order.id, {
      onSuccess() {
        setCancelling(null);
        invalidateAfterTrade(queryClient);
        toast({ title: 'Order cancelled', tone: 'success' });
      },
      onError(error) {
        setCancelling(null);
        toast({
          title:
            error?.code === 'ORDER_NOT_CANCELLABLE'
              ? 'This order is no longer pending'
              : 'Could not cancel the order',
          description: error?.message,
          tone: 'danger',
        });
        queryClient.invalidateQueries({ queryKey: ['orders'] });
      },
    });
  }

  return (
    <Card>
      <h2 className="text-h4 text-primary">Open orders</h2>
      <ul className="mt-3 divide-y divide-divider">
        {orders.map((order) => (
          <li key={order.id} className="flex items-center justify-between gap-3 py-2.5">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <SideBadge side={order.side} />
                <span className="text-body-s text-primary">{orderTypeLabel(order)}</span>
              </div>
              <p className="mt-0.5 text-caption text-secondary">
                {formatNumber(order.quantity)} shares · placed {formatDateTimeIST(order.placedAt)}
              </p>
            </div>
            <Button variant="outline" size="sm" onClick={() => setCancelling(order)}>
              Cancel
            </Button>
          </li>
        ))}
      </ul>

      <Modal
        open={Boolean(cancelling)}
        onClose={() => setCancelling(null)}
        title="Cancel this order?"
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setCancelling(null)}>
              Keep order
            </Button>
            <Button
              variant="danger"
              onClick={() => cancelling && cancel(cancelling)}
              disabled={cancelMutation.isPending}
            >
              {cancelMutation.isPending ? 'Cancelling…' : 'Cancel order'}
            </Button>
          </>
        }
      >
        <p className="text-body text-secondary">
          {cancelling?.side === 'BUY'
            ? 'The reserved virtual funds will be released.'
            : 'The reserved shares will be released.'}
        </p>
      </Modal>
    </Card>
  );
}
