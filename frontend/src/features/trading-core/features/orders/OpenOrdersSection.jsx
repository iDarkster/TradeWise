import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Amount } from '../../components/ui/Amount.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { DataTable } from '../../components/ui/DataTable.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { InstrumentLogo } from '../../components/ui/InstrumentLogo.jsx';
import { Modal } from '../../components/ui/Modal.jsx';
import { SideBadge } from '../../components/ui/Badges.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { formatNumber, formatPrice } from '../../lib/format.js';
import { formatRelativeExpiry, orderTypeLabel } from '../../lib/trading.js';
import { formatDateTimeIST } from '../../lib/wallet.js';
import { invalidateAfterTrade, useCancelOrder, useOpenOrders } from '../../hooks/trading/index.js';
import { useToast } from '../../providers/toast-context.js';

function InstrumentCell({ order }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <InstrumentLogo symbol={order.instrument?.symbol} logoUrl={order.instrument?.logoUrl} size={32} />
      <span className="min-w-0">
        <span className="block truncate text-body font-medium text-primary">
          {order.instrument?.name ?? order.instrument?.symbol}
        </span>
        <span className="block truncate text-caption text-muted">
          {order.instrument?.symbol} · {order.instrument?.exchange}
        </span>
      </span>
    </div>
  );
}

/**
 * PENDING orders. Polls every 15s while visible; when an order leaves the
 * set the app refreshes balances and says so, because it just executed.
 */
export function OpenOrdersSection({ onOpenOrder }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const query = useOpenOrders();
  const cancelMutation = useCancelOrder();
  const [cancelling, setCancelling] = useState(null);
  const previousIds = useRef(null);

  const orders = useMemo(
    () => (Array.isArray(query.data?.data) ? query.data.data : []),
    [query.data],
  );

  useEffect(() => {
    if (!query.data) return;
    const current = new Set(orders.map((order) => order.id));
    const previous = previousIds.current;
    previousIds.current = current;
    if (!previous || previous.size === 0) return;

    const left = [...previous].filter((id) => !current.has(id));
    if (left.length > 0) {
      invalidateAfterTrade(queryClient);
      toast({
        title: 'Order executed',
        description: 'An open order has left your open orders.',
        tone: 'success',
      });
    }
  }, [query.data, orders, queryClient, toast]);

  function cancelOrder() {
    if (!cancelling) return;
    cancelMutation.mutate(cancelling.id, {
      onSuccess() {
        setCancelling(null);
        invalidateAfterTrade(queryClient);
        toast({ title: 'Order cancelled', tone: 'success' });
      },
      onError(error) {
        setCancelling(null);
        if (error?.code === 'ORDER_NOT_CANCELLABLE') {
          toast({
            title: 'This order is no longer open',
            description: 'It may have executed just now.',
            tone: 'danger',
          });
          queryClient.invalidateQueries({ queryKey: ['orders'] });
          return;
        }
        toast({ title: 'Could not cancel the order', description: error?.message, tone: 'danger' });
      },
    });
  }

  if (query.isPending) {
    return (
      <div role="status" className="space-y-2">
        <span className="sr-only">Loading open orders…</span>
        {[0, 1, 2].map((row) => (
          <Skeleton key={row} className="h-16 w-full" />
        ))}
      </div>
    );
  }

  if (query.isError) {
    return (
      <div role="alert" className="rounded-lg border border-default bg-surface p-5">
        <p className="text-body text-secondary">Your open orders could not be loaded.</p>
        <Button variant="outline" size="sm" className="mt-3" onClick={() => query.refetch()}>
          Retry
        </Button>
      </div>
    );
  }

  if (orders.length === 0) {
    return (
      <div className="rounded-lg border border-default bg-surface">
        <EmptyState
          title="No open orders"
          description="Limit orders that are waiting for the market appear here."
          action={
            <Link to="/explore">
              <Button variant="primary">Explore stocks</Button>
            </Link>
          }
        />
      </div>
    );
  }

  const columns = [
    {
      key: 'instrument',
      header: 'Instrument',
      render: (order) => <InstrumentCell order={order} />,
    },
    { key: 'side', header: 'Side', render: (order) => <SideBadge side={order.side} /> },
    {
      key: 'type',
      header: 'Type',
      render: (order) => orderTypeLabel(order),
    },
    {
      key: 'quantity',
      header: 'Qty',
      align: 'right',
      numeric: true,
      render: (order) => formatNumber(order.quantity),
    },
    {
      key: 'reserved',
      header: 'Reserved',
      align: 'right',
      render: (order) =>
        order.side === 'BUY' ? (
          <Amount value={order.reservedAmount} />
        ) : (
          `${formatNumber(order.reservedQuantity)} shares`
        ),
    },
    {
      key: 'placedAt',
      header: 'Placed',
      render: (order) => (
        <span className="text-body-s text-secondary">{formatDateTimeIST(order.placedAt)}</span>
      ),
    },
    {
      key: 'validUntil',
      header: 'Expires',
      render: (order) => (
        <span className="text-body-s text-secondary">{formatRelativeExpiry(order.validUntil)}</span>
      ),
    },
    {
      key: 'action',
      header: 'Action',
      align: 'right',
      render: (order) => (
        <Button variant="outline" size="sm" onClick={() => setCancelling(order)}>
          Cancel
        </Button>
      ),
    },
  ];

  return (
    <>
      <div className="hidden md:block">
        <DataTable
          columns={columns}
          rows={orders}
          caption="Open orders"
          dashedHeader
          onRowClick={onOpenOrder}
          emptyMessage="No open orders"
        />
      </div>

      <ul className="divide-y divide-divider rounded-lg border border-default bg-surface md:hidden">
        {orders.map((order) => (
          <li key={order.id} className="px-4 py-3">
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => onOpenOrder?.(order)}
                className="flex min-w-0 flex-1 items-center gap-3 text-left"
              >
                <InstrumentLogo symbol={order.instrument?.symbol} logoUrl={order.instrument?.logoUrl} size={32} />
                <span className="min-w-0">
                  <span className="block truncate text-body font-medium text-primary">
                    {order.instrument?.symbol}
                  </span>
                  <span className="block truncate text-caption text-secondary">
                    {orderTypeLabel(order)} · {formatNumber(order.quantity)} qty
                  </span>
                </span>
              </button>
              <Button variant="text-link" size="sm" onClick={() => setCancelling(order)}>
                Cancel
              </Button>
            </div>
            <p className="mt-1.5 text-caption text-secondary">
              {order.side === 'BUY' ? (
                <>
                  Reserved <Amount value={order.reservedAmount} /> · expires{' '}
                  {formatRelativeExpiry(order.validUntil)}
                </>
              ) : (
                <>
                  {formatNumber(order.reservedQuantity)} reserved · expires{' '}
                  {formatRelativeExpiry(order.validUntil)}
                </>
              )}
            </p>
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
            <Button variant="danger" onClick={cancelOrder} disabled={cancelMutation.isPending}>
              {cancelMutation.isPending ? 'Cancelling…' : 'Cancel order'}
            </Button>
          </>
        }
      >
        <p className="text-body text-secondary">
          {cancelling?.side === 'SELL'
            ? 'The reserved shares will be released.'
            : 'The reserved virtual funds will be released.'}
        </p>
        {cancelling ? (
          <p className="mt-2 text-body-s text-secondary">
            {cancelling.instrument?.symbol} · {orderTypeLabel(cancelling)} ·{' '}
            {formatPrice(cancelling.limitPrice)}
          </p>
        ) : null}
      </Modal>
    </>
  );
}
