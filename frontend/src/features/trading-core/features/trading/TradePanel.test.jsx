import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { installApi, installMatchMedia, ok } from '../../test/apiMock.js';
import { renderWithProviders } from '../../test/utils.jsx';
import { TradePanel } from './TradePanel.jsx';

const CONFIG = {
  mode: 'PRACTICE',
  priceBandPercent: '20',
  maxOrderValue: '10000000.0000',
  pendingOrderExpiryDays: 7,
  maxPendingOrdersPerUser: 50,
};

const WALLET = {
  walletId: 'w1',
  currency: 'INR',
  availableBalance: '1000000.0000',
  reservedBalance: '0.0000',
  totalBalance: '1000000.0000',
  updatedAt: '2026-11-21T09:30:00.000Z',
};

const HOLDING = {
  instrument: { id: 'inst-1', symbol: 'RELIANCE', exchange: 'NSE', name: 'Reliance Industries' },
  quantity: 14,
  reservedQuantity: 2,
  availableQuantity: 12,
  avgPrice: '664.6900',
  investedAmount: '9305.6600',
  currentPrice: '1000.0000',
  currentValue: '14000.0000',
  unrealizedPnl: '4694.3400',
  unrealizedPnlPercent: '50.4451',
  dayChange: '140.0000',
  dayChangePercent: '1.0101',
};

const INSTRUMENT = {
  id: 'inst-1',
  symbol: 'RELIANCE',
  exchange: 'NSE',
  name: 'Reliance Industries Limited',
  instrumentType: 'equity',
  isTradable: true,
  currency: 'INR',
  quote: {
    price: '1000.0000',
    change: '10.0000',
    changePercent: '1.0101',
    marketState: 'closed',
    isStale: false,
    asOf: '2026-11-20T10:00:00.000Z',
  },
};

const BUY_CHARGES = {
  turnover: '10000.0000',
  charges: [
    { code: 'BROKERAGE', side: 'BUY', label: 'Brokerage', amount: '5.0000' },
    { code: 'STT', side: 'BUY', label: 'STT', amount: '0.0000' },
  ],
  gstBase: '5.0000',
  totalCharges: '5.9000',
  netPayable: '10005.9000',
  schedule: { id: 's1', version: 3, name: 'NSE Delivery' },
  warnings: [],
};

const SELL_CHARGES = {
  ...BUY_CHARGES,
  totalCharges: '59.0000',
  netProceeds: '9941.0000',
  netPayable: undefined,
};

function makePreview(body, overrides = {}) {
  const isBuy = body.side === 'BUY';
  return {
    tradingMode: 'PRACTICE',
    marketState: 'closed',
    marketOpen: false,
    quantity: body.quantity,
    side: body.side,
    orderType: body.orderType,
    referencePrice: '1000.0000',
    priceAsOf: '2026-11-20T10:00:00.000Z',
    isStale: false,
    turnover: '10000.0000',
    charges: isBuy ? BUY_CHARGES : { ...SELL_CHARGES, netPayable: undefined },
    requiredFunds: isBuy ? '10005.9000' : '0.0000',
    availableFunds: '1000000.0000',
    requiredQuantity: isBuy ? 0 : body.quantity,
    availableQuantity: isBuy ? 0 : 12,
    reservePrice: '1000.0000',
    executableNow: true,
    warnings: [],
    canPlace: true,
    expectedOutcome: 'EXECUTE_NOW',
    ...overrides,
  };
}

const EXECUTED_ORDER = {
  id: 'order-1',
  side: 'BUY',
  orderType: 'MARKET',
  quantity: 10,
  status: 'EXECUTED',
  statusReason: null,
  statusMessage: 'Executed.',
  reservedAmount: '10005.9000',
  reservedQuantity: 0,
  reservationState: 'RELEASED',
  placedAt: '2026-11-23T10:00:00.000Z',
  executedAt: '2026-11-23T10:00:01.000Z',
  executionPrice: '1000.0000',
  netAmount: '10005.9000',
  totalCharges: '5.9000',
  executedWhileMarketClosed: true,
};

const EXECUTED_TRADE = {
  id: 'trade-1',
  orderId: 'order-1',
  side: 'BUY',
  quantity: 10,
  price: '1000.0000',
  turnover: '10000.0000',
  charges: BUY_CHARGES.charges,
  totalCharges: '5.9000',
  netAmount: '10005.9000',
  chargeSchedule: { id: 's1', version: 3, name: 'NSE Delivery' },
  executedWhileMarketClosed: true,
  executedAt: '2026-11-23T10:00:01.000Z',
};

function setup({
  config = CONFIG,
  wallet = WALLET,
  holding = null,
  instrument = INSTRUMENT,
  previewOverrides = {},
  previewError = null,
  placeResponse = null,
} = {}) {
  installMatchMedia();
  const api = installApi([
    { match: '/api/trading/config', respond: ok(config) },
    { match: '/api/wallet', respond: ok(wallet) },
    { match: '/api/portfolio/holdings/by-instrument/', respond: ok({ holding }) },
    { match: '/api/market/status', respond: ok({ state: 'closed', isOpen: false }) },
    {
      match: '/api/orders/preview',
      method: 'POST',
      respond: previewError ?? (({ body }) => ok(makePreview(body, previewOverrides))),
    },
    {
      match: '/api/orders',
      method: 'POST',
      respond:
        placeResponse ??
        (() =>
          ok({
            order: { ...EXECUTED_ORDER },
            trade: EXECUTED_TRADE,
            replayed: false,
          })),
    },
  ]);

  renderWithProviders(<TradePanel instrument={instrument} />);
  return api;
}

/** Placement POSTs only (the preview path also contains /api/orders). */
function placeCalls(api) {
  return api.calls.filter((call) => call.method === 'POST' && /\/api\/orders$/.test(call.url));
}

async function enterQuantity(quantity = '10') {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText('Qty'), quantity);
  return user;
}

async function openReview() {
  const user = await enterQuantity();
  expect(await screen.findByTestId('expected-outcome')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Review buy order' }));
  return user;
}

describe('TradePanel — order form', () => {
  it('debounces the preview into one request and shows a skeleton first', async () => {
    const api = setup();

    await enterQuantity('10');
    expect(screen.getByText('Calculating order preview…')).toBeInTheDocument();

    await waitFor(() => expect(api.callsTo('/api/orders/preview', 'POST')).toHaveLength(1));
    expect(await screen.findByTestId('expected-outcome')).toHaveTextContent(
      'Executes immediately at ~₹1,000.00',
    );

    const body = api.callsTo('/api/orders/preview', 'POST')[0].body;
    expect(body).toEqual({
      instrumentId: 'inst-1',
      side: 'BUY',
      orderType: 'MARKET',
      quantity: 10,
    });
  });

  it('switches to SELL and sends a SELL preview', async () => {
    const api = setup();
    const user = userEvent.setup();
    await user.click(screen.getByRole('radio', { name: 'Sell' }));

    expect(screen.getByRole('button', { name: 'Review sell order' })).toBeInTheDocument();
    await enterQuantity('2');

    await waitFor(() => expect(api.callsTo('/api/orders/preview', 'POST').length).toBe(1));
    expect(api.callsTo('/api/orders/preview', 'POST')[0].body.side).toBe('SELL');
    expect(await screen.findByText('Net proceeds')).toBeInTheDocument();
  });

  it('prefills the limit price once, validates the price band and offers the market price', async () => {
    setup();
    const user = userEvent.setup();
    await user.click(screen.getByRole('radio', { name: 'Limit' }));

    const price = screen.getByLabelText('Limit price');
    expect(price).toHaveValue('1000.0000');
    expect(screen.getByText(/Allowed range ₹800.00 – ₹1,200.00/)).toBeInTheDocument();

    await user.clear(price);
    await user.type(price, '799');
    expect(screen.getByText('Enter a price between ₹800.00 and ₹1,200.00.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Review buy order' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Use market price' }));
    expect(price).toHaveValue('1000.0000');
  });

  it('shows the server rejection message and disables the action', async () => {
    setup({
      previewOverrides: {
        canPlace: false,
        expectedOutcome: 'REJECTED',
        rejectionCode: 'ORDER_VALUE_LIMIT',
        rejectionMessage: 'This order is larger than the maximum order value allowed.',
      },
    });
    await enterQuantity('10');

    expect(await screen.findByTestId('expected-outcome')).toHaveTextContent(
      'This order is larger than the maximum order value allowed.',
    );
    expect(screen.getByRole('button', { name: 'Review buy order' })).toBeDisabled();
  });

  it('explains a funds shortfall in decimal-safe words', async () => {
    setup({ wallet: { ...WALLET, availableBalance: '1000.0000' } });
    await enterQuantity('10');

    expect(await screen.findByText(/You need/)).toHaveTextContent(
      'You need ₹9,005.90 more virtual funds.',
    );
  });

  it('shows available and reserved shares for a SELL and fills Max', async () => {
    setup({ holding: HOLDING });
    const user = userEvent.setup();
    await user.click(screen.getByRole('radio', { name: 'Sell' }));

    expect(await screen.findByText(/Available: 12/)).toHaveTextContent('(2 reserved)');
    await user.click(screen.getByRole('button', { name: 'Max' }));
    expect(screen.getByLabelText('Qty')).toHaveValue('12');
  });

  it('shows the practice market-closed note in PRACTICE mode', async () => {
    setup();
    expect(
      await screen.findByText(
        /The market is closed. In practice mode, market orders execute at the last available price/,
      ),
    ).toBeInTheDocument();
  });

  it('shows the REALISTIC market-closed warning instead', async () => {
    setup({ config: { ...CONFIG, mode: 'REALISTIC' } });
    expect(
      await screen.findByText(
        /The market is closed. Market orders can't be placed; limit orders wait until the market opens./,
      ),
    ).toBeInTheDocument();
  });

  it('warns about a delayed price', async () => {
    setup({ instrument: { ...INSTRUMENT, quote: { ...INSTRUMENT.quote, isStale: true } } });
    expect(
      await screen.findByText(/This price is delayed, so it may change before the order executes./),
    ).toBeInTheDocument();
    expect(screen.getByText('Delayed data')).toBeInTheDocument();
  });

  it('shows a notice for a non-tradable instrument', () => {
    setup({ instrument: { ...INSTRUMENT, isTradable: false } });
    expect(screen.getByText(/This instrument cannot be traded on TradeWise/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Review buy order' })).toBeNull();
  });
});

describe('TradePanel — review and result', () => {
  it('reviews, places once and shows the EXECUTED result with focus and links', async () => {
    const api = setup();
    await openReview();

    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('Review order')).toBeInTheDocument();
    expect(within(dialog).getByText('Net payable')).toBeInTheDocument();

    const walletsBefore = api.callsTo('/api/wallet').length;
    const place = within(dialog).getByRole('button', { name: 'Place order' });
    fireEvent.click(place);
    fireEvent.click(place);

    await waitFor(() => expect(placeCalls(api)).toHaveLength(1));
    const body = placeCalls(api)[0].body;
    expect(body.clientOrderId).toMatch(/^tw-/);

    expect(await screen.findByRole('heading', { name: 'Order executed' })).toHaveFocus();
    expect(screen.getByText('Executed while market closed')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View order' })).toHaveAttribute(
      'href',
      '/orders?order=order-1',
    );

    await waitFor(() => expect(api.callsTo('/api/wallet').length).toBeGreaterThan(walletsBefore));
  });

  it('shows the PENDING result with the reservation and expiry', async () => {
    setup({
      placeResponse: ok({
        order: {
          ...EXECUTED_ORDER,
          status: 'PENDING',
          reservationState: 'HELD',
          reservedAmount: '10005.9000',
          validUntil: '2026-11-30T10:00:00.000Z',
        },
        trade: null,
        replayed: false,
      }),
    });

    await openReview();
    await userEvent.click(screen.getByRole('button', { name: 'Place order' }));

    expect(await screen.findByRole('heading', { name: 'Order placed' })).toBeInTheDocument();
    expect(screen.getByText('Funds reserved')).toBeInTheDocument();
    expect(screen.getByText('₹10,005.90')).toBeInTheDocument();
  });

  it('treats a 201 REJECTED order as a calm outcome and allows editing', async () => {
    setup({
      placeResponse: ok({
        order: {
          ...EXECUTED_ORDER,
          status: 'REJECTED',
          statusReason: 'INSUFFICIENT_FUNDS',
          statusMessage: 'You do not have enough available balance for this order.',
          executionPrice: undefined,
          netAmount: undefined,
        },
        trade: null,
        replayed: false,
      }),
    });

    await openReview();
    await userEvent.click(screen.getByRole('button', { name: 'Place order' }));

    expect(await screen.findByRole('heading', { name: 'Order not placed' })).toBeInTheDocument();
    expect(
      screen.getByText('You do not have enough available balance for this order.'),
    ).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Edit order' }));
    expect(screen.getByRole('button', { name: 'Place order' })).toBeInTheDocument();
  });

  it('retries an unconfirmed order with the same clientOrderId', async () => {
    let attempt = 0;
    installMatchMedia();
    const api = installApi([
      { match: '/api/trading/config', respond: ok(CONFIG) },
      { match: '/api/wallet', respond: ok(WALLET) },
      { match: '/api/portfolio/holdings/by-instrument/', respond: ok({ holding: null }) },
      { match: '/api/market/status', respond: ok({ state: 'closed' }) },
      {
        match: '/api/orders/preview',
        method: 'POST',
        respond: ({ body }) => ok(makePreview(body)),
      },
      {
        match: '/api/orders',
        method: 'POST',
        respond: () => {
          attempt += 1;
          if (attempt === 1) {
            return {
              ok: false,
              status: 503,
              json: async () => ({
                success: false,
                error: { code: 'SERVICE_UNAVAILABLE', message: 'Upstream unavailable' },
              }),
              text: async () =>
                JSON.stringify({
                  success: false,
                  error: { code: 'SERVICE_UNAVAILABLE', message: 'Upstream unavailable' },
                }),
            };
          }
          return ok({ order: EXECUTED_ORDER, trade: EXECUTED_TRADE, replayed: false });
        },
      },
    ]);
    renderWithProviders(<TradePanel instrument={INSTRUMENT} />);

    await openReview();
    await userEvent.click(screen.getByRole('button', { name: 'Place order' }));

    expect(
      await screen.findByRole('heading', { name: "We couldn't confirm your order" }),
    ).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Retry order' }));
    await waitFor(() => expect(placeCalls(api)).toHaveLength(2));

    const [first, second] = placeCalls(api);
    expect(second.body.clientOrderId).toBe(first.body.clientOrderId);
    expect(await screen.findByRole('heading', { name: 'Order executed' })).toBeInTheDocument();
  });

  it('notes a replayed order', async () => {
    setup({
      placeResponse: ok({ order: EXECUTED_ORDER, trade: EXECUTED_TRADE, replayed: true }),
    });

    await openReview();
    await userEvent.click(screen.getByRole('button', { name: 'Place order' }));

    expect(await screen.findByText('This order was already placed earlier.')).toBeInTheDocument();
  });

  it('shows field-level errors from a 400 and returns to editing', async () => {
    const payload = {
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Request validation failed',
        details: {
          fields: {
            quantity: 'quantity must be a whole number',
          },
        },
      },
    };
    setup({
      placeResponse: {
        ok: false,
        status: 400,
        json: async () => payload,
        text: async () => JSON.stringify(payload),
      },
    });

    await openReview();
    await userEvent.click(screen.getByRole('button', { name: 'Place order' }));

    expect(
      await screen.findByText('Quantity: quantity must be a whole number'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Place order' })).toBeInTheDocument();
  });
});
