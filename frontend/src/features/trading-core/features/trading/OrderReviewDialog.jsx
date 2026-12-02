import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { cn } from '../../lib/cn.js';
import { Amount } from '../../components/ui/Amount.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Modal } from '../../components/ui/Modal.jsx';
import { Sheet } from '../../components/ui/Sheet.jsx';
import { SideBadge } from '../../components/ui/Badges.jsx';
import { CheckIcon, InfoIcon, WarningIcon } from '../../components/ui/icons.jsx';
import { formatNumber, formatPrice } from '../../lib/format.js';
import { formatDateTimeIST } from '../../lib/wallet.js';
import { orderTypeLabel } from '../../lib/trading.js';
import { useMediaQuery } from '../../hooks/useMediaQuery.js';

function DetailRow({ label, value, strong = false }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1.5">
      <span className="text-body-s text-secondary">{label}</span>
      <span
        className={cn(
          'text-right tabular-nums text-primary',
          strong ? 'text-body font-semibold' : 'text-body',
        )}
      >
        {value}
      </span>
    </div>
  );
}

function ResultIcon({ outcome }) {
  if (outcome === 'EXECUTED') {
    return (
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-success-bg text-success-text">
        <CheckIcon className="h-5 w-5" />
      </span>
    );
  }
  if (
    outcome === 'REJECTED' ||
    outcome === 'UNCERTAIN' ||
    outcome === 'CONFLICT' ||
    outcome === 'ERROR'
  ) {
    return (
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-surface-2 text-warning">
        <WarningIcon className="h-5 w-5" />
      </span>
    );
  }
  return (
    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-surface-2 text-link-alt">
      <InfoIcon className="h-5 w-5" />
    </span>
  );
}

const HEADINGS = {
  EXECUTED: 'Order executed',
  PENDING: 'Order placed',
  REJECTED: 'Order not placed',
  UNCERTAIN: "We couldn't confirm your order",
  CONFLICT: 'This order was already placed',
  ERROR: 'The order could not be placed',
};

/**
 * Review + result dialog. Modal on tablet/desktop, bottom sheet on mobile.
 * TradePanel owns all state; this component renders it and submits the form.
 */
export function OrderReviewDialog({
  open,
  onClose,
  onEdit,
  onPlace,
  onRetry,
  placing,
  instrument,
  order,
  preview,
  review,
}) {
  const mobile = useMediaQuery('(max-width: 767px)');
  const headingRef = useRef(null);
  const outcome = review.outcome ?? null;
  const step = review.step ?? 'review';

  useEffect(() => {
    if (open && step === 'result') headingRef.current?.focus();
  }, [open, step, outcome]);

  const netValue =
    order?.side === 'BUY' ? preview?.charges?.netPayable : preview?.charges?.netProceeds;

  const content =
    step === 'review' ? (
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!placing) onPlace?.();
        }}
        className="space-y-4"
      >
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="truncate text-body-l font-semibold text-primary">{instrument?.name}</p>
            <p className="text-body-s text-secondary">
              {instrument?.symbol} · {instrument?.exchange}
            </p>
          </div>
          <SideBadge side={order?.side} />
        </div>

        <dl className="divide-y divide-divider border-y border-divider">
          <DetailRow label="Order type" value={orderTypeLabel(order)} />
          <DetailRow label="Quantity" value={formatNumber(order?.quantity)} />
          <DetailRow
            label="Price"
            value={
              order?.orderType === 'MARKET'
                ? `At market price ~${formatPrice(preview?.referencePrice)}`
                : formatPrice(order?.limitPrice)
            }
          />
          <DetailRow label="Order value" value={<Amount value={preview?.turnover} />} />
          <DetailRow
            label="Total charges"
            value={<Amount value={preview?.charges?.totalCharges} />}
          />
          <DetailRow
            label={order?.side === 'BUY' ? 'Net payable' : 'Net proceeds'}
            strong
            value={<Amount value={netValue} />}
          />
        </dl>

        {review.modeNote ? (
          <p className="rounded-md border border-warning bg-surface-2 p-3 text-body-s text-primary">
            {review.modeNote}
          </p>
        ) : null}

        {order?.orderType === 'LIMIT' && review.expiryDays ? (
          <p className="text-body-s text-secondary">
            Pending limit orders expire after {review.expiryDays}{' '}
            {review.expiryDays === 1 ? 'day' : 'days'}.
          </p>
        ) : null}

        {review.errorMessage ? (
          <div role="alert" className="rounded-md border border-danger bg-danger-bg p-3">
            <p className="text-body-s text-danger-text">{review.errorMessage}</p>
          </div>
        ) : null}

        {review.fieldErrors?.quantity || review.fieldErrors?.limitPrice ? (
          <div role="alert" className="space-y-1 text-body-s text-danger-text">
            {review.fieldErrors.quantity ? <p>Quantity: {review.fieldErrors.quantity}</p> : null}
            {review.fieldErrors.limitPrice ? (
              <p>Limit price: {review.fieldErrors.limitPrice}</p>
            ) : null}
          </div>
        ) : null}

        <div className="flex gap-3 pt-1">
          <Button variant="outline" size="touch" className="flex-1" onClick={onEdit} type="button">
            Edit
          </Button>
          <Button
            variant="primary"
            size="touch"
            type="submit"
            className="flex-1"
            disabled={placing}
          >
            {placing ? 'Placing…' : 'Place order'}
          </Button>
        </div>
      </form>
    ) : (
      <div className="space-y-4" aria-live="polite">
        <div className="flex items-start gap-3">
          <ResultIcon outcome={outcome} />
          <div className="min-w-0">
            <h3
              ref={headingRef}
              tabIndex={-1}
              className="text-h4 font-semibold text-primary focus:outline-none"
            >
              {HEADINGS[outcome] ?? 'Order update'}
            </h3>
            <p className="mt-0.5 text-body-s text-secondary">
              {outcome === 'EXECUTED'
                ? `${formatNumber(order?.quantity)} ${
                    order?.quantity === 1 ? 'share' : 'shares'
                  } of ${instrument?.symbol}`
                : outcome === 'PENDING'
                  ? 'Your reservation is held until this order completes or expires.'
                  : review.message}
            </p>
          </div>
        </div>

        {outcome === 'EXECUTED' ? (
          <dl className="divide-y divide-divider border-y border-divider">
            <DetailRow
              label="Executed price"
              value={formatPrice(review.trade?.price ?? order?.executionPrice)}
            />
            <DetailRow
              label="Quantity"
              value={formatNumber(review.trade?.quantity ?? order?.quantity)}
            />
            <DetailRow
              label="Net amount"
              value={<Amount value={review.trade?.netAmount ?? order?.netAmount} />}
            />
            <DetailRow
              label="Total charges"
              value={<Amount value={review.trade?.totalCharges ?? order?.totalCharges} />}
            />
          </dl>
        ) : null}

        {outcome === 'PENDING' ? (
          <dl className="divide-y divide-divider border-y border-divider">
            <DetailRow
              label={order?.side === 'BUY' ? 'Funds reserved' : 'Shares reserved'}
              value={
                order?.side === 'BUY' ? (
                  <Amount value={order?.reservedAmount} />
                ) : (
                  formatNumber(order?.reservedQuantity)
                )
              }
            />
            <DetailRow label="Valid until" value={formatDateTimeIST(order?.validUntil)} />
          </dl>
        ) : null}

        {review.replayed ? (
          <p className="text-body-s text-secondary">This order was already placed earlier.</p>
        ) : null}

        {outcome === 'EXECUTED' &&
        (review.trade?.executedWhileMarketClosed || order?.executedWhileMarketClosed) ? (
          <p className="inline-flex rounded-pill bg-surface-2 px-3 py-1 text-caption text-secondary">
            Executed while market closed
          </p>
        ) : null}

        {outcome === 'UNCERTAIN' ? (
          <p className="text-body-s text-secondary">
            Check Orders before trying again — retrying is safe and will not create a duplicate
            order.
          </p>
        ) : null}

        <div className="flex flex-wrap items-center gap-3 pt-1">
          {outcome === 'UNCERTAIN' ? (
            <Button variant="primary" size="touch" onClick={onRetry} disabled={placing}>
              {placing ? 'Retrying…' : 'Retry order'}
            </Button>
          ) : null}

          {outcome === 'REJECTED' || outcome === 'CONFLICT' || outcome === 'ERROR' ? (
            <Button variant="outline" size="touch" onClick={onEdit}>
              Edit order
            </Button>
          ) : null}

          {order?.id ? (
            <Link
              to={`/orders?order=${order.id}`}
              className="inline-flex h-11 items-center rounded-sm px-2 text-body font-medium text-link-alt hover:underline"
            >
              View order
            </Link>
          ) : null}

          {outcome === 'UNCERTAIN' ? (
            <Link
              to="/orders"
              className="inline-flex h-11 items-center rounded-sm px-2 text-body font-medium text-link-alt hover:underline"
            >
              View orders
            </Link>
          ) : null}

          <Button variant="outline" size="touch" onClick={onClose} className="ml-auto">
            Done
          </Button>
        </div>
      </div>
    );

  const title = step === 'review' ? 'Review order' : 'Order update';

  if (mobile) {
    return (
      <Sheet open={open} onClose={onClose} title={title} label="Order review">
        {content}
      </Sheet>
    );
  }

  return (
    <Modal open={open} onClose={onClose} title={title} size="sm">
      {content}
    </Modal>
  );
}
