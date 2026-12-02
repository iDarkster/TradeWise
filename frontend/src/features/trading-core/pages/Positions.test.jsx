import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fail, installApi, installMatchMedia, ok } from '../test/apiMock.js';
import { renderWithProviders } from '../test/utils.jsx';
import Positions from './Positions.jsx';

const OPEN_ONE = {
  id: 'pos-open-1',
  instrument: { id: 'inst-1', symbol: 'RELIANCE', exchange: 'NSE', name: 'Reliance Industries' },
  status: 'OPEN',
  openedAt: '2026-11-20T05:00:00.000Z',
  closedAt: null,
  boughtQuantity: 5,
  soldQuantity: 1,
  remainingQuantity: 4,
  avgPrice: '900.0000',
  investedAmount: '3600.0000',
  currentPrice: '1000.0000',
  unrealizedPnl: '400.0000',
  buyValue: '4500.0000',
  sellValue: '1000.0000',
  buyCharges: '5.0000',
  sellCharges: '2.0000',
  grossRealizedPnl: '100.0000',
  realizedPnl: '93.0000',
  holdingDays: 3.0,
  returnPercent: null,
};

const OPEN_TWO = {
  ...OPEN_ONE,
  id: 'pos-open-2',
  instrument: { id: 'inst-2', symbol: 'TCS', exchange: 'NSE', name: 'Tata Consultancy' },
  openedAt: '2026-11-21T05:00:00.000Z',
  boughtQuantity: 2,
  soldQuantity: 0,
  remainingQuantity: 2,
  avgPrice: '2000.0000',
  investedAmount: '4000.0000',
  unrealizedPnl: '-100.0000',
  buyValue: '4000.0000',
  sellValue: '0.0000',
  buyCharges: '4.0000',
  sellCharges: '0.0000',
  grossRealizedPnl: '0.0000',
  realizedPnl: '0.0000',
};

const CLOSED = {
  id: 'pos-closed',
  instrument: { id: 'inst-1', symbol: 'RELIANCE', exchange: 'NSE', name: 'Reliance Industries' },
  status: 'CLOSED',
  openedAt: '2026-11-12T05:00:00.000Z',
  closedAt: '2026-11-18T05:00:00.000Z',
  boughtQuantity: 10,
  soldQuantity: 10,
  remainingQuantity: 0,
  avgPrice: null,
  investedAmount: null,
  currentPrice: null,
  unrealizedPnl: null,
  buyValue: '1000.0000',
  sellValue: '1200.0000',
  buyCharges: '5.0000',
  sellCharges: '6.0000',
  grossRealizedPnl: '200.0000',
  realizedPnl: '189.0000',
  holdingDays: 6.0,
  returnPercent: '18.81',
};

const SELL_TRADE = {
  id: 'trade-1',
  orderId: 'order-1',
  instrument: { id: 'inst-1', symbol: 'RELIANCE', exchange: 'NSE', name: 'Reliance Industries' },
  side: 'SELL',
  quantity: 10,
  price: '120.0000',
  turnover: '1200.0000',
  charges: [{ code: 'BROKERAGE', label: 'Brokerage', side: 'SELL', amount: '6.0000' }],
  totalCharges: '6.0000',
  netAmount: '1194.0000',
  chargeSchedule: { id: 'schedule-1', version: 1, name: 'NSE Delivery' },
  costBasis: '1000.0000',
  allocatedBuyCharges: '5.0000',
  grossPnl: '200.0000',
  netPnl: '189.0000',
  executedWhileMarketClosed: true,
  executedAt: '2026-11-18T05:00:00.000Z',
};

const BUY_TRADE = {
  ...SELL_TRADE,
  id: 'trade-2',
  orderId: 'order-2',
  side: 'BUY',
  quantity: 10,
  price: '100.0000',
  turnover: '1000.0000',
  totalCharges: '5.0000',
  netAmount: '1005.0000',
  costBasis: null,
  allocatedBuyCharges: null,
  grossPnl: null,
  netPnl: null,
  executedWhileMarketClosed: false,
  executedAt: '2026-11-12T05:00:00.000Z',
};

const SUMMARY = {
  openCount: 2,
  closedCount: 1,
  closedWinners: 1,
  closedLosers: 0,
  closedBreakeven: 0,
  winRatePercent: '100.00',
  totalRealizedPnl: '282.0000',
  avgHoldingDays: 6.0,
  best: {
    positionId: 'pos-closed',
    instrument: { id: 'inst-1', symbol: 'RELIANCE', name: 'Reliance Industries' },
    realizedPnl: '189.0000',
    returnPercent: '18.81',
  },
  worst: null,
};

const QUOTES = [
  {
    instrumentId: 'inst-1',
    price: '1000.0000',
    change: '10.0000',
    changePercent: '1.0101',
    marketState: 'closed',
    isStale: false,
  },
  {
    instrumentId: 'inst-2',
    price: '1995.0000',
    change: '-5.0000',
    changePercent: '-0.2500',
    marketState: 'closed',
    isStale: false,
  },
];

const CONFIG = {
  mode: 'PRACTICE',
  priceBandPercent: '20',
  maxOrderValue: '10000000.0000',
  pendingOrderExpiryDays: 7,
  maxPendingOrdersPerUser: 50,
};

const GAINERS = Array.from({ length: 5 }, (_, index) => ({
  instrumentId: `gain-${index}`,
  symbol: `GAIN${index}`,
  exchange: 'NSE',
  name: `Gainer ${index}`,
  price: '100.0000',
  change: '5.0000',
  changePercent: '5.0000',
}));

const ORDER = {
  id: 'order-1',
  instrument: { id: 'inst-1', symbol: 'RELIANCE', exchange: 'NSE', name: 'Reliance Industries' },
  side: 'SELL',
  orderType: 'MARKET',
  quantity: 10,
  limitPrice: null,
  status: 'EXECUTED',
  statusReason: null,
  reservationState: 'RELEASED',
  placedAt: '2026-11-18T05:00:00.000Z',
  executedAt: '2026-11-18T05:00:00.000Z',
  validUntil: '2026-11-25T05:00:00.000Z',
  executionPrice: '120.0000',
  netAmount: '1194.0000',
  totalCharges: '6.0000',
};

function exportResponse() {
  return {
    ok: true,
    status: 200,
    blob: async () => new Blob(['trade_id\r\n'], { type: 'text/csv' }),
    headers: {
      get(name) {
        if (name === 'Content-Disposition') {
          return 'attachment; filename="tradewise-trades-2026-11-23.csv"';
        }
        return null;
      },
    },
  };
}

function routes(overrides = {}) {
  const {
    open = [OPEN_ONE, OPEN_TWO],
    closed = [CLOSED],
    trades = [SELL_TRADE, BUY_TRADE],
    detail = { position: CLOSED, trades: [BUY_TRADE, SELL_TRADE] },
  } = overrides;

  return [
    { match: '/api/positions/summary', respond: ok(SUMMARY) },
    {
      match: '/api/positions/pos-',
      respond:
        detail === 'not-found' ? fail('Position not found', 'POSITION_NOT_FOUND', 404) : ok(detail),
    },
    {
      match: '/api/positions?',
      respond: ({ url }) =>
        url.includes('status=closed')
          ? ok(closed, {
              page: Number(new URLSearchParams(url.split('?')[1] ?? '').get('page')) || 1,
              pageSize: 20,
              total: 45,
            })
          : ok(open, { page: 1, pageSize: 50, total: open.length }),
    },
    { match: '/api/trades/export', respond: exportResponse() },
    {
      match: '/api/trades?',
      respond: ok(trades, { page: 1, pageSize: 20, total: trades.length }),
    },
    { match: '/api/market/quotes', respond: ok(QUOTES) },
    { match: '/api/market/movers', respond: ok(GAINERS) },
    { match: '/api/market/status', respond: ok({ state: 'closed' }) },
    { match: '/api/trading/config', respond: ok(CONFIG) },
    { match: '/api/wallet', respond: ok({ availableBalance: '500000.0000' }) },
    { match: '/api/portfolio/holdings/by-instrument/', respond: ok({ holding: null }) },
    { match: '/api/orders/order-1', respond: ok({ ...ORDER, trade: SELL_TRADE }) },
  ];
}

function renderPositions(route = '/positions', overrides = {}) {
  installMatchMedia();
  const api = installApi(routes(overrides));
  renderWithProviders(<Positions />, { route });
  return api;
}

afterEach(() => {
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe('Positions — summary and open tab', () => {
  it('shows summary metrics, masks values and loads every quote in one request', async () => {
    const api = renderPositions();

    expect(await screen.findByText('Win rate')).toBeInTheDocument();
    expect(screen.getByText('100.00%')).toBeInTheDocument();
    expect(screen.getByText('1 of 1 closed positions were profitable')).toBeInTheDocument();
    expect(screen.getAllByText(/₹282\.00/).length).toBeGreaterThan(0);

    expect((await screen.findAllByText('RELIANCE')).length).toBeGreaterThan(0);
    expect(screen.getByText('bought 5 · sold 1')).toBeInTheDocument();
    expect(screen.getByText('₹3,600.00')).toBeInTheDocument();

    const quoteCalls = api.callsTo('/api/market/quotes', 'GET');
    expect(quoteCalls).toHaveLength(1);
    expect(quoteCalls[0].url).toContain('inst-1');
    expect(quoteCalls[0].url).toContain('inst-2');

    await userEvent.click(screen.getByRole('button', { name: 'Hide amounts' }));
    expect(screen.getAllByText('Amount hidden').length).toBeGreaterThan(0);
  });

  it('sorts client-side with 3-state aria-sort', async () => {
    renderPositions();
    await screen.findAllByText('RELIANCE');

    const header = screen.getByRole('columnheader', { name: /Unrealised P&L/ });
    expect(header).toHaveAttribute('aria-sort', 'none');

    await userEvent.click(within(header).getByRole('button'));
    expect(header).toHaveAttribute('aria-sort', 'ascending');

    await userEvent.click(within(header).getByRole('button'));
    expect(header).toHaveAttribute('aria-sort', 'descending');

    await userEvent.click(within(header).getByRole('button'));
    expect(header).toHaveAttribute('aria-sort', 'none');
  });

  it('opens the TradePanel sheet with the chosen side', async () => {
    renderPositions();
    await screen.findAllByText('RELIANCE');

    await userEvent.click(screen.getAllByRole('button', { name: 'Sell' })[0]);

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('radio', { name: 'Sell' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(within(dialog).getByText('Trade')).toBeInTheDocument();
  });

  it('shows the spec empty state with five gainers when nothing is open', async () => {
    renderPositions('/positions', { open: [] });

    expect(await screen.findByText('No open positions')).toBeInTheDocument();
    expect(
      screen.getByText('Positions you open by buying stocks will appear here.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Top gainers today')).toBeInTheDocument();
    for (let index = 0; index < 5; index += 1) {
      expect(
        await screen.findByRole('link', { name: new RegExp(`Gainer ${index}`) }),
      ).toBeInTheDocument();
    }
    expect(screen.getByRole('link', { name: 'See more' })).toHaveAttribute(
      'href',
      '/stocks?sort=changePercent&order=desc',
    );
  });
});

describe('Positions — closed tab', () => {
  it('lists closed round trips, sorts and paginates', async () => {
    const api = renderPositions('/positions?tab=closed');

    expect((await screen.findAllByText('Reliance Industries')).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/18\.81%/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/₹189\.00/).length).toBeGreaterThan(0);

    const closedCall = api
      .callsTo('/api/positions?', 'GET')
      .find((call) => call.url.includes('status=closed'));
    expect(closedCall).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Sort by'), { target: { value: 'realizedPnl' } });
    await waitFor(() =>
      expect(
        api.callsTo('/api/positions?', 'GET').some((call) => call.url.includes('sort=realizedPnl')),
      ).toBe(true),
    );

    await userEvent.click(screen.getByRole('button', { name: 'Next page' }));
    await waitFor(() =>
      expect(
        api.callsTo('/api/positions?', 'GET').some((call) => call.url.includes('page=2')),
      ).toBe(true),
    );
  });

  it('validates the date range and clears filters', async () => {
    renderPositions('/positions?tab=closed&from=2026-11-20&to=2026-11-01&instrumentId=inst-1', {
      closed: [],
    });

    expect(
      await screen.findByText('The start date must be on or before the end date.'),
    ).toBeInTheDocument();
    expect(await screen.findByText('No closed positions match your filters.')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(await screen.findByText(/No closed positions yet\./)).toBeInTheDocument();
  });
});

describe('Positions — trade history', () => {
  it('lists sells with P&L, buys with a dash, the market-closed tag and opens the order', async () => {
    const api = renderPositions('/positions?tab=history');

    expect((await screen.findAllByText('RELIANCE')).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Market closed').length).toBeGreaterThan(0);
    expect(screen.getAllByText('—').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/₹189\.00/).length).toBeGreaterThan(0);

    const table = screen.getByRole('table', { name: 'Trade history' });
    fireEvent.click(within(table).getAllByText('RELIANCE')[0]);
    expect(await screen.findByText('Profit & loss')).toBeInTheDocument();
    expect(api.callsTo('/api/orders/order-1', 'GET')).toHaveLength(1);
  });

  it('downloads the CSV with the current filters and shows a toast', async () => {
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: vi.fn(() => 'blob:trades'),
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      value: vi.fn(),
    });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    const api = renderPositions('/positions?tab=history&side=sell&from=2026-11-01');

    await screen.findAllByText('RELIANCE');
    await userEvent.click(screen.getByRole('button', { name: 'Download CSV' }));

    await waitFor(() => expect(api.callsTo('/api/trades/export', 'GET')).toHaveLength(1));
    const call = api.callsTo('/api/trades/export', 'GET')[0];
    expect(call.url).toContain('side=SELL');
    expect(call.url).toContain('from=2026-11-01');
    expect(
      await screen.findByText('Downloaded tradewise-trades-2026-11-23.csv'),
    ).toBeInTheDocument();
  });
});

describe('Positions — detail sheet', () => {
  it('deep-links a closed position with the P&L explanation and its trades', async () => {
    renderPositions('/positions?tab=closed&position=pos-closed');

    expect(await screen.findByText('Trades')).toBeInTheDocument();
    expect(screen.getByText(/what you received from selling/)).toBeInTheDocument();
    expect(screen.getAllByText('12 Nov 2026, 10:30').length).toBeGreaterThan(0);
    expect(screen.getAllByText('₹1,200.00').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/₹189\.00/).length).toBeGreaterThan(0);
    expect(within(screen.getByRole('dialog')).getAllByText('Closed').length).toBeGreaterThan(0);
    expect(screen.getAllByRole('button', { name: 'View order' }).length).toBeGreaterThan(0);
  });

  it('shows a not-found message for an unknown position deep link', async () => {
    renderPositions('/positions?position=pos-missing', { detail: 'not-found' });
    expect(await screen.findByText('This position could not be found.')).toBeInTheDocument();
  });
});
