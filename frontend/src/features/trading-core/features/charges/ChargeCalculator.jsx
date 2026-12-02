import { useSearchParams } from 'react-router-dom';
import { Badge } from '../../components/ui/Badge.jsx';
import { Card } from '../../components/ui/Card.jsx';
import { Input } from '../../components/ui/Input.jsx';
import { SegmentedTabs } from '../../components/ui/SegmentedTabs.jsx';
import { ChargeBreakdown } from '../../components/market/ChargeBreakdown.jsx';
import { useChargeEstimate } from '../../hooks/charges/index.js';
import { useDebouncedValue } from '../../hooks/useDebouncedValue.js';
import { useInstrumentBySymbol } from '../../hooks/market/index.js';
import { formatAsOf, formatPrice } from '../../lib/format.js';
import { InstrumentCombobox } from './InstrumentCombobox.jsx';

const MAX_QUANTITY = 1_000_000;
const MAX_PRICE = 10_000_000;
const ESTIMATE_DELAY_MS = 400;

const QTY_PATTERN = /^\d+$/;
const PRICE_PATTERN = /^\d{1,10}(\.\d{1,4})?$/;

function quantityError(value) {
  if (!value) return 'Enter a quantity';
  if (!QTY_PATTERN.test(value)) return 'Quantity must be a whole number';
  const quantity = Number(value);
  if (quantity < 1) return 'Quantity must be at least 1';
  if (quantity > MAX_QUANTITY) return 'Quantity cannot exceed 10,00,000';
  return null;
}

function priceError(value) {
  if (!value) return 'Enter a price or use the market price';
  if (!PRICE_PATTERN.test(value)) return 'Price must be a decimal with at most 4 decimal places';
  if (!/[1-9]/.test(value)) return 'Price must be greater than zero';
  if (Number(value) > MAX_PRICE) return 'Price cannot exceed ₹1,00,00,000';
  return null;
}

/** URL params are the single source of truth so a trade panel can deep-link here. */
function readState(params) {
  return {
    symbol: (params.get('symbol') ?? '').trim().toUpperCase().slice(0, 40),
    exchange: (params.get('exchange') ?? '').trim().toUpperCase().slice(0, 10),
    side: params.get('side') === 'SELL' ? 'SELL' : 'BUY',
    qty: (params.get('qty') ?? '').slice(0, 12),
    price: (params.get('price') ?? '').slice(0, 20),
    // An absent `price` means "use the market price".
    useMarket: !params.has('price'),
  };
}

function writeParams(state) {
  const params = new URLSearchParams();
  if (state.symbol) params.set('symbol', state.symbol);
  if (state.exchange) params.set('exchange', state.exchange);
  params.set('side', state.side);
  if (state.qty) params.set('qty', state.qty);
  if (!state.useMarket) params.set('price', state.price);
  return params;
}

const SIDE_ITEMS = [
  { value: 'BUY', label: 'Buy' },
  { value: 'SELL', label: 'Sell' },
];

export function ChargeCalculator() {
  const [searchParams, setSearchParams] = useSearchParams();
  const state = readState(searchParams);
  const update = (patch) => setSearchParams(writeParams({ ...state, ...patch }), { replace: true });

  const instrumentQuery = useInstrumentBySymbol(state.exchange, state.symbol);
  const instrument = instrumentQuery.data ?? null;
  const instrumentId = instrument?.instrumentId ?? null;

  const debouncedQty = useDebouncedValue(state.qty, ESTIMATE_DELAY_MS);
  const debouncedPrice = useDebouncedValue(state.price, ESTIMATE_DELAY_MS);

  const qtyMessage = state.qty ? quantityError(state.qty) : null;
  const priceMessage = !state.useMarket && state.price ? priceError(state.price) : null;

  const ready =
    Boolean(instrumentId) &&
    quantityError(debouncedQty) === null &&
    (state.useMarket || priceError(debouncedPrice) === null);

  const estimate = useChargeEstimate(
    {
      instrumentId,
      side: state.side,
      quantity: Number(debouncedQty),
      price: state.useMarket ? undefined : debouncedPrice,
    },
    { enabled: ready },
  );

  const failed = estimate.isError || estimate.isRefetchError;
  const loading = estimate.isPending || estimate.isPlaceholderData;

  const selectInstrument = (item) => {
    update({ symbol: item.symbol, exchange: item.exchange });
  };

  return (
    <Card className="p-5 sm:p-6">
      <h2 className="text-h3 text-primary">Charge calculator</h2>
      <p className="mt-1 text-body-s text-secondary">
        Estimate what a simulated equity delivery trade would cost.
      </p>

      <div className="mt-5 space-y-4">
        <InstrumentCombobox
          symbol={state.symbol}
          exchange={state.exchange}
          selected={instrument}
          onSelect={selectInstrument}
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <SegmentedTabs
            items={SIDE_ITEMS}
            value={state.side}
            onChange={(side) => update({ side })}
            ariaLabel="Trade side"
          />
          <span className="text-caption text-muted">Equity delivery only</span>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label="Quantity"
            inputMode="numeric"
            autoComplete="off"
            placeholder="e.g. 10"
            value={state.qty}
            error={qtyMessage ?? undefined}
            hint={state.qty ? undefined : 'Number of shares'}
            onChange={(event) => update({ qty: event.target.value })}
          />
          <Input
            label="Price (₹)"
            inputMode="decimal"
            autoComplete="off"
            placeholder="e.g. 1000.00"
            value={state.price}
            disabled={state.useMarket}
            error={priceMessage ?? undefined}
            hint={state.useMarket ? 'Using the latest market price' : 'Up to 4 decimal places'}
            onChange={(event) => update({ price: event.target.value })}
          />
        </div>

        <label className="flex w-fit cursor-pointer items-center gap-2 text-body-s text-primary">
          <input
            type="checkbox"
            checked={state.useMarket}
            onChange={(event) => update({ useMarket: event.target.checked })}
            className="h-4 w-4 rounded-xs border-input-border accent-brand"
          />
          Use market price
        </label>

        {state.useMarket && estimate.data?.priceSource === 'market' ? (
          <div className="flex flex-wrap items-center gap-2 text-body-s">
            <span className="text-secondary">Market price</span>
            <span className="font-medium tabular-nums text-primary">
              {formatPrice(estimate.data.price)}
            </span>
            {estimate.data.isStale ? <Badge tone="warning">Delayed data</Badge> : null}
            {estimate.data.priceAsOf ? (
              <span className="text-caption text-muted">{formatAsOf(estimate.data.priceAsOf)}</span>
            ) : null}
          </div>
        ) : null}

        {instrumentQuery.isError && state.symbol ? (
          <p role="alert" className="text-body-s text-danger-text">
            That stock could not be found. Pick another one.
          </p>
        ) : null}

        <div className="border-t border-divider pt-4">
          {!state.symbol ? (
            <div className="rounded-md border border-dashed border-divider-dashed bg-surface px-4 py-8 text-center">
              <p className="text-body text-secondary">Choose a stock to see the charges</p>
            </div>
          ) : null}

          {state.symbol && !ready && !failed ? (
            <p className="text-body-s text-muted">
              Enter a valid quantity{state.useMarket ? '' : ' and price'} to see the charges.
            </p>
          ) : null}

          {ready && loading ? <ChargeBreakdown status="loading" /> : null}

          {ready && !loading && failed ? (
            <ChargeBreakdown status="error" onRetry={() => estimate.refetch()} />
          ) : null}

          {ready && !loading && !failed && estimate.data ? (
            <ChargeBreakdown estimate={estimate.data} />
          ) : null}
        </div>
      </div>
    </Card>
  );
}
