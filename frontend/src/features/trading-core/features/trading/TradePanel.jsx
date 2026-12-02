import { useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { cn } from '../../lib/cn.js';
import { toFieldErrors } from '../../lib/formErrors.js';
import { formatAsOf, formatNumber, formatPrice } from '../../lib/format.js';
import {
  compareDecimal,
  isWithinPriceBand,
  priceBandBounds,
  subtractDecimal,
  toScaled,
} from '../../lib/decimal.js';
import { bandRangeLabel, createClientOrderId, previewToBreakdown } from '../../lib/trading.js';
import { MARKET_STATE_LABEL } from '../../config/market.js';
import { useDebouncedValue } from '../../hooks/useDebouncedValue.js';
import { useValueFlash } from '../../hooks/useValueFlash.js';
import { useWallet } from '../../hooks/wallet/index.js';
import {
  invalidateAfterTrade,
  orderKeys,
  useHoldingForInstrument,
  useOrderPreview,
  usePlaceOrder,
  useTradingConfig,
} from '../../hooks/trading/index.js';
import { useToast } from '../../providers/toast-context.js';
import { Amount } from '../../components/ui/Amount.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Card } from '../../components/ui/Card.jsx';
import { Chip } from '../../components/ui/Chip.jsx';
import { InstrumentLogo } from '../../components/ui/InstrumentLogo.jsx';
import { PriceDelta } from '../../components/ui/PriceDelta.jsx';
import { Popover } from '../../components/ui/Popover.jsx';
import { PriceInput, QuantityInput } from '../../components/ui/NumberInputs.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { ChargeBreakdown } from '../../components/market/ChargeBreakdown.jsx';
import { InfoIcon, WarningIcon } from '../../components/ui/icons.jsx';
import { RadioPills } from './RadioPills.jsx';
import { OrderReviewDialog } from './OrderReviewDialog.jsx';

const SIDES = [
  { value: 'BUY', label: 'Buy' },
  { value: 'SELL', label: 'Sell' },
];

const TYPES = [
  { value: 'MARKET', label: 'Market' },
  { value: 'LIMIT', label: 'Limit' },
];

const PRICE_PATTERN = /^\d{1,14}(\.\d{1,4})?$/;

/**
 * Delivery-trading panel: live preview from the server's shared evaluator,
 * review dialog, idempotent placement and a truthful result state.
 *
 * Every number shown is a decimal string from the API; the only arithmetic is
 * the decimal-safe helpers in lib/decimal.js.
 */
export function TradePanel({ instrument, initialSide = 'BUY', variant = 'inline', onClose }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const quote = instrument?.quote ?? null;
  const price = quote?.price ?? null;
  const tradable =
    Boolean(instrument) && instrument.instrumentType === 'equity' && Boolean(instrument.isTradable);

  const configQuery = useTradingConfig({ enabled: tradable });
  const config = configQuery.data ?? null;
  const walletQuery = useWallet({ enabled: tradable });
  const holdingQuery = useHoldingForInstrument(instrument?.id, { enabled: tradable });
  const holding = holdingQuery.data?.holding ?? null;
  const placeMutation = usePlaceOrder();

  const [side, setSide] = useState(initialSide);
  const [orderType, setOrderType] = useState('MARKET');
  const [quantityText, setQuantityText] = useState('');
  const [limitText, setLimitText] = useState('');
  const [limitTouched, setLimitTouched] = useState(false);
  const [showCharges, setShowCharges] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [review, setReview] = useState({ step: 'review' });
  const [snapshot, setSnapshot] = useState(null);

  const clientOrderIdRef = useRef(null);
  const actionRef = useRef(null);
  // Synchronous guard: two clicks in the same tick must still submit once.
  const submittingRef = useRef(false);

  useEffect(() => {
    setSide(initialSide);
    setOrderType('MARKET');
    setQuantityText('');
    setLimitText('');
    setLimitTouched(false);
    setShowCharges(false);
    setReview({ step: 'review' });
    setReviewOpen(false);
    setSnapshot(null);
    clientOrderIdRef.current = null;
  }, [instrument?.id, initialSide]);

  // A changed order field means a new order: retire the idempotency key.
  const fieldSignature = `${instrument?.id ?? ''}|${side}|${orderType}|${quantityText}|${
    orderType === 'LIMIT' ? limitText : ''
  }`;
  const lastSignature = useRef(fieldSignature);
  useEffect(() => {
    if (lastSignature.current !== fieldSignature) {
      lastSignature.current = fieldSignature;
      clientOrderIdRef.current = null;
    }
  }, [fieldSignature]);

  // Prefill the limit price once the market price is known (never overwrite).
  useEffect(() => {
    if (orderType === 'LIMIT' && !limitTouched && !limitText && price) setLimitText(String(price));
  }, [orderType, limitTouched, limitText, price]);

  const quantity = /^\d+$/.test(quantityText) ? Number(quantityText) : null;
  const limitPrice = orderType === 'LIMIT' ? limitText : null;
  const band =
    price && config?.priceBandPercent
      ? priceBandBounds(price, config.priceBandPercent)
      : { min: null, max: null };
  const limitPriceError = useMemo(() => {
    if (orderType !== 'LIMIT') return null;
    if (!limitText) return 'Enter a limit price.';
    if (!PRICE_PATTERN.test(limitText) || (toScaled(limitText) ?? 0n) <= 0n) {
      return 'Enter a valid price with up to 4 decimals.';
    }
    if (
      price &&
      config?.priceBandPercent &&
      !isWithinPriceBand(limitText, price, config.priceBandPercent)
    ) {
      return `Enter a price between ${formatPrice(band.min)} and ${formatPrice(band.max)}.`;
    }
    return null;
  }, [orderType, limitText, price, config, band.min, band.max]);

  const inputsValid =
    tradable &&
    Number.isInteger(quantity) &&
    quantity >= 1 &&
    quantity <= 1_000_000 &&
    !limitPriceError;

  const previewParams = inputsValid
    ? {
        instrumentId: instrument.id,
        side,
        orderType,
        quantity,
        ...(orderType === 'LIMIT' ? { limitPrice } : {}),
      }
    : null;
  const previewKey = previewParams ? JSON.stringify(previewParams) : '';
  const debouncedKey = useDebouncedValue(previewKey, 400);
  const settledParams = debouncedKey ? JSON.parse(debouncedKey) : null;
  const settled = Boolean(previewParams) && debouncedKey === previewKey;
  const previewQuery = useOrderPreview(settledParams ?? {}, { enabled: Boolean(settledParams) });

  const preview =
    settled && previewQuery.data && !previewQuery.isPlaceholderData ? previewQuery.data : undefined;
  const previewLoading =
    inputsValid &&
    (!settled || previewQuery.isPending || (previewQuery.isFetching && !previewQuery.data));

  const breakdown = preview ? previewToBreakdown(preview) : null;
  const availableFunds = walletQuery.data?.availableBalance ?? null;
  const shortfall =
    preview?.requiredFunds &&
    availableFunds &&
    compareDecimal(preview.requiredFunds, availableFunds) > 0
      ? subtractDecimal(preview.requiredFunds, availableFunds)
      : null;

  const marketClosed = Boolean(quote) && quote.marketState !== 'open';
  const tradingMode = config?.mode ?? 'PRACTICE';
  const marketAsOf = preview?.priceAsOf ?? quote?.asOf ?? null;

  let actionReason = null;
  if (!tradable) actionReason = 'Trading is not available for this instrument.';
  else if (configQuery.isError) actionReason = 'The trading rules could not be loaded.';
  else if (!quantity) actionReason = 'Enter a number of shares.';
  else if (quantity < 1) actionReason = 'Quantity must be at least 1.';
  else if (quantity > 1_000_000) actionReason = 'Quantity must be 1,000,000 or fewer.';
  else if (limitPriceError) actionReason = limitPriceError;
  else if (previewLoading) actionReason = 'Checking this order…';
  else if (previewQuery.isError) actionReason = 'The order check failed. Retry the check.';
  else if (!preview) actionReason = 'Enter your order details.';
  else if (!preview.canPlace)
    actionReason = preview.rejectionMessage ?? 'This order cannot be placed.';

  const modeNote =
    marketClosed && orderType === 'MARKET' && tradingMode === 'PRACTICE'
      ? `The market is closed. In practice mode, market orders execute at the last available price (as of ${formatAsOf(
          marketAsOf,
        ).replace(/^As of /, '')}).`
      : null;

  function changeSide(next) {
    setSide(next);
  }

  function changeType(next) {
    setOrderType(next);
    if (next === 'LIMIT' && !limitTouched && !limitText && price) setLimitText(String(price));
  }

  function selectMax() {
    const available = Math.max(0, holding?.availableQuantity ?? 0);
    if (available > 0) setQuantityText(String(available));
  }

  function openReview() {
    if (actionReason || !preview) return;
    if (!clientOrderIdRef.current) clientOrderIdRef.current = createClientOrderId();
    setSnapshot({
      instrumentId: instrument.id,
      side,
      orderType,
      quantity,
      limitPrice,
      preview,
    });
    setReview({
      step: 'review',
      expiryDays: config?.pendingOrderExpiryDays,
      modeNote,
    });
    setReviewOpen(true);
  }

  function resetInputs() {
    setQuantityText('');
    if (orderType === 'LIMIT') {
      setLimitText(price ? String(price) : '');
      setLimitTouched(false);
    }
  }

  function submitOrder() {
    if (!snapshot || placeMutation.isPending || submittingRef.current) return;
    submittingRef.current = true;
    if (!clientOrderIdRef.current) clientOrderIdRef.current = createClientOrderId();

    const body = {
      instrumentId: instrument.id,
      side: snapshot.side,
      orderType: snapshot.orderType,
      quantity: snapshot.quantity,
      ...(snapshot.orderType === 'LIMIT' ? { limitPrice: snapshot.limitPrice } : {}),
      clientOrderId: clientOrderIdRef.current,
    };

    placeMutation.mutate(body, {
      onSuccess(result) {
        submittingRef.current = false;
        clientOrderIdRef.current = null;
        const order = result.order;
        const trade = result.trade ?? null;

        if (order.status === 'EXECUTED') {
          invalidateAfterTrade(queryClient);
          toast({
            title: `Order executed: ${instrument.symbol}`,
            tone: 'success',
          });
          resetInputs();
        } else if (order.status === 'PENDING') {
          invalidateAfterTrade(queryClient);
          toast({ title: `Order placed: ${instrument.symbol}` });
          resetInputs();
        } else {
          queryClient.invalidateQueries({ queryKey: orderKeys.all });
        }

        setReview({
          step: 'result',
          outcome: order.status,
          order,
          trade,
          replayed: result.replayed,
          message: order.statusMessage,
        });
      },
      onError(error) {
        submittingRef.current = false;
        if (error?.status === 400) {
          const fieldErrors = toFieldErrors(error.details);
          setReview({
            step: 'review',
            fieldErrors,
            errorMessage: fieldErrors.quantity || fieldErrors.limitPrice ? null : error.message,
            expiryDays: config?.pendingOrderExpiryDays,
            modeNote,
          });
          return;
        }

        if (error?.code === 'IDEMPOTENCY_KEY_REUSED') {
          clientOrderIdRef.current = null;
          setReview({ step: 'result', outcome: 'CONFLICT', message: error.message });
          return;
        }

        if (!error?.status || error.status === 429 || error.status >= 500) {
          setReview({
            step: 'result',
            outcome: 'UNCERTAIN',
            message: "We couldn't confirm your order. Check Orders before trying again.",
          });
          return;
        }

        setReview({ step: 'result', outcome: 'ERROR', message: error.message });
      },
    });
  }

  function closeDialog() {
    setReviewOpen(false);
    setReview({ step: 'review' });
    setSnapshot(null);
    requestAnimationFrame(() => actionRef.current?.focus());
  }

  function editOrder() {
    setReview((current) => ({
      step: 'review',
      expiryDays: config?.pendingOrderExpiryDays,
      modeNote,
      fieldErrors: current.fieldErrors,
    }));
  }

  const flash = useValueFlash(price);

  if (!instrument) return null;

  if (!tradable) {
    return (
      <Card className={cardClass(variant)}>
        <h2 className="text-h4 text-primary">Trading</h2>
        <p className="mt-2 text-body text-secondary">
          This instrument cannot be traded on TradeWise. Trading is available for active delivery
          stocks only.
        </p>
        {onClose ? (
          <Button variant="outline" className="mt-4" onClick={onClose}>
            Close
          </Button>
        ) : null}
      </Card>
    );
  }

  const sideLabel = side === 'BUY' ? 'buy' : 'sell';
  const executions = preview?.expectedOutcome === 'EXECUTE_NOW';
  const expectedOutcome = executions
    ? `Executes immediately at ~${formatPrice(preview?.referencePrice)}`
    : orderType === 'LIMIT'
      ? `Stays pending until the price is ${formatPrice(limitText)} or ${
          side === 'BUY' ? 'lower' : 'higher'
        }`
      : 'Stays pending until the next matching run';

  return (
    <Card className={cardClass(variant)}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <InstrumentLogo symbol={instrument.symbol} logoUrl={instrument.logoUrl} size={32} />
          <div className="min-w-0">
            <p className="truncate text-body font-semibold text-primary">{instrument.name}</p>
            <p className="truncate text-caption text-secondary">
              {instrument.symbol} · {instrument.exchange}
            </p>
          </div>
        </div>
        {onClose ? (
          <Button variant="text-link" size="sm" onClick={onClose} aria-label="Close trade panel">
            Close
          </Button>
        ) : null}
      </div>

      <div className="mt-3 flex flex-wrap items-baseline justify-between gap-2">
        <span className={cn('text-h3 tabular-nums text-primary transition-colors', flash)}>
          {formatPrice(price, { currency: instrument.currency })}
        </span>
        {quote ? <PriceDelta value={quote.change} changePercent={quote.changePercent} /> : null}
      </div>
      {quote ? (
        <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-caption text-secondary">
          <span>{formatAsOf(quote.asOf)}</span>
          <span aria-hidden="true">·</span>
          <span>{MARKET_STATE_LABEL[quote.marketState] ?? 'Market closed'}</span>
          {quote.isStale ? <Badge tone="warning">Delayed data</Badge> : null}
        </p>
      ) : (
        <p className="mt-1 text-caption text-secondary">Price unavailable right now.</p>
      )}

      <div className="mt-5 space-y-4">
        <div
          role="radiogroup"
          aria-label="Order side"
          className="grid grid-cols-2 gap-2"
          onKeyDown={(event) => {
            if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
            event.preventDefault();
            changeSide(side === 'BUY' ? 'SELL' : 'BUY');
          }}
        >
          {SIDES.map((option) => {
            const selected = side === option.value;
            const buy = option.value === 'BUY';
            return (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={selected}
                tabIndex={selected ? 0 : -1}
                onClick={() => changeSide(option.value)}
                className={cn(
                  'h-11 rounded-sm border text-body font-semibold transition-colors',
                  selected
                    ? buy
                      ? 'border-transparent bg-success-bg text-success-text'
                      : 'border-transparent bg-danger-bg text-danger-text'
                    : 'border-default bg-surface text-secondary hover:bg-hover hover:text-primary',
                )}
              >
                {option.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Chip selected className="h-8 cursor-default px-3 text-body-s">
              Delivery
            </Chip>
            <Popover
              label="About delivery orders"
              trigger={
                <button
                  type="button"
                  aria-label="About delivery orders"
                  className="rounded-full p-1 text-muted hover:bg-hover hover:text-primary"
                >
                  <InfoIcon className="h-3.5 w-3.5" />
                </button>
              }
            >
              <p className="max-w-[240px] text-body-s text-secondary">
                TradeWise supports delivery trades only: shares are held in your portfolio until you
                sell them.
              </p>
            </Popover>
          </div>
          <RadioPills label="Order type" value={orderType} options={TYPES} onChange={changeType} />
        </div>

        <div>
          <div className="flex items-end justify-between gap-3">
            <div className="min-w-0 flex-1">
              <QuantityInput
                label="Qty"
                value={quantityText}
                onChange={setQuantityText}
                placeholder="0"
              />
            </div>
            {side === 'SELL' ? (
              <div className="mb-1 shrink-0 text-right">
                <p className="text-caption text-secondary">
                  Available: {formatNumber(holding?.availableQuantity ?? 0)}
                  {holding?.reservedQuantity > 0 ? (
                    <span className="ml-1 text-muted">
                      ({formatNumber(holding.reservedQuantity)} reserved)
                    </span>
                  ) : null}
                </p>
                <button
                  type="button"
                  onClick={selectMax}
                  disabled={!holding?.availableQuantity}
                  className="text-body-s font-medium text-link-alt hover:underline disabled:opacity-50"
                >
                  Max
                </button>
              </div>
            ) : (
              <div className="mb-1 shrink-0 text-right">
                <p className="text-caption text-secondary">Available funds</p>
                <p className="text-body-s font-medium tabular-nums text-primary">
                  <Amount value={availableFunds} />
                </p>
              </div>
            )}
          </div>
        </div>

        {orderType === 'LIMIT' ? (
          <div>
            <PriceInput
              label="Limit price"
              value={limitText}
              onChange={(value) => {
                setLimitTouched(true);
                setLimitText(value);
              }}
              error={limitTouched || limitText ? limitPriceError : null}
              placeholder="0.00"
            />
            <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
              <p className="text-caption text-muted">
                {band.min && config?.priceBandPercent
                  ? bandRangeLabel(price, config.priceBandPercent)
                  : 'Enter a price near the market price.'}
              </p>
              <button
                type="button"
                onClick={() => {
                  setLimitTouched(false);
                  setLimitText(price ? String(price) : '');
                }}
                className="text-caption font-medium text-link-alt hover:underline"
              >
                Use market price
              </button>
            </div>
          </div>
        ) : null}

        <div aria-live="polite" className="rounded-md border border-divider bg-surface-2 p-3">
          {!inputsValid ? (
            <p className="text-body-s text-secondary">
              Enter a quantity{orderType === 'LIMIT' ? ' and a valid limit price' : ''} to see the
              order preview.
            </p>
          ) : previewLoading ? (
            <div role="status" className="space-y-2">
              <span className="sr-only">Calculating order preview…</span>
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-4 w-2/3" />
            </div>
          ) : previewQuery.isError ? (
            <div role="alert">
              <p className="text-body-s text-secondary">The order preview could not be loaded.</p>
              <Button
                variant="outline"
                size="sm"
                className="mt-2"
                onClick={() => previewQuery.refetch()}
              >
                Retry
              </Button>
            </div>
          ) : preview ? (
            <div className="space-y-2.5">
              <div className="flex items-baseline justify-between gap-4">
                <span className="text-body-s text-secondary">Order value</span>
                <span className="text-body-s font-medium">
                  <Amount value={preview.turnover} tone="neutral" />
                </span>
              </div>

              <div className="flex items-baseline justify-between gap-4">
                <span className="text-body-s text-secondary">Total charges</span>
                <span className="text-body-s font-medium">
                  <Amount value={breakdown?.totalCharges} tone="neutral" />
                </span>
              </div>

              {breakdown ? (
                <div>
                  <button
                    type="button"
                    aria-expanded={showCharges}
                    onClick={() => setShowCharges((value) => !value)}
                    className="text-caption font-medium text-link-alt hover:underline"
                  >
                    {showCharges ? 'Hide charge breakdown' : 'View charge breakdown'}
                  </button>
                  {showCharges ? (
                    <div className="mt-3 border-t border-divider pt-3">
                      <ChargeBreakdown estimate={breakdown} />
                    </div>
                  ) : null}
                </div>
              ) : null}

              {side === 'BUY' ? (
                <>
                  <div className="flex items-baseline justify-between gap-4 border-t border-divider pt-2.5">
                    <span className="text-body-s font-medium text-primary">Funds required</span>
                    <span className="text-body-s font-semibold">
                      <Amount value={preview.requiredFunds} tone="neutral" />
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between gap-4">
                    <span className="text-body-s text-secondary">Available</span>
                    <span className="text-body-s">
                      <Amount value={availableFunds} tone="muted" />
                    </span>
                  </div>
                  {shortfall ? (
                    <p className="text-body-s font-medium text-danger-text">
                      You need <Amount value={shortfall} tone="danger" /> more virtual funds.
                    </p>
                  ) : null}
                </>
              ) : (
                <div className="flex items-baseline justify-between gap-4 border-t border-divider pt-2.5">
                  <span className="text-body-s font-medium text-primary">Net proceeds</span>
                  <span className="text-body-s font-semibold">
                    <Amount value={breakdown?.netProceeds} tone="neutral" />
                  </span>
                </div>
              )}

              <p className="text-body-s text-secondary" data-testid="expected-outcome">
                {preview.canPlace ? expectedOutcome : preview.rejectionMessage}
              </p>
            </div>
          ) : null}
        </div>

        {marketClosed && orderType === 'MARKET' ? (
          <div
            role="status"
            className="flex items-start gap-2 rounded-md border border-warning bg-surface-2 p-3"
          >
            <InfoIcon className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
            <p className="text-body-s text-primary">
              {tradingMode === 'PRACTICE'
                ? `The market is closed. In practice mode, market orders execute at the last available price (as of ${formatAsOf(
                    marketAsOf,
                  ).replace(/^As of /, '')}).`
                : "The market is closed. Market orders can't be placed; limit orders wait until the market opens."}
            </p>
          </div>
        ) : null}

        {quote?.isStale ? (
          <div
            role="status"
            className="flex items-start gap-2 rounded-md border border-warning bg-surface-2 p-3"
          >
            <WarningIcon className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
            <p className="text-body-s text-primary">
              This price is delayed, so it may change before the order executes.
            </p>
          </div>
        ) : null}

        <div>
          <Button
            ref={actionRef}
            variant={side === 'BUY' ? 'primary' : 'danger'}
            size="touch"
            fullWidth
            onClick={openReview}
            disabled={Boolean(actionReason)}
            aria-describedby={actionReason ? 'trade-action-reason' : undefined}
          >
            Review {sideLabel} order
          </Button>
          {actionReason ? (
            <p id="trade-action-reason" className="mt-2 text-body-s text-secondary">
              {actionReason}
            </p>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-divider pt-3 text-body-s text-secondary">
          <span>
            Virtual balance: <Amount value={availableFunds} /> available
          </span>
          <Link to="/wallet" className="font-medium text-link-alt hover:underline">
            View virtual funds
          </Link>
        </div>
      </div>

      <OrderReviewDialog
        open={reviewOpen}
        onClose={closeDialog}
        onEdit={editOrder}
        onPlace={submitOrder}
        onRetry={submitOrder}
        placing={placeMutation.isPending}
        instrument={instrument}
        order={review.order ?? snapshot}
        preview={snapshot?.preview ?? preview}
        review={review}
      />
    </Card>
  );
}

function cardClass(variant) {
  return variant === 'sheet' ? 'rounded-none border-0 p-0 shadow-none' : 'rounded-lg';
}
