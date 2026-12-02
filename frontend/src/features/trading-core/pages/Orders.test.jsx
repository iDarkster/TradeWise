import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { installApi, installMatchMedia, ok, fail } from '../test/apiMock.js';
import { renderWithProviders } from '../test/utils.jsx';
import Orders from './Orders.jsx';

const PENDING_BUY = {
  id: 'pending-1',
  instrument: { id: 'inst-1', symbol: 'RELIANCE', exchange: 'NSE', name: 'Reliance Industries' },
  side: 'BUY',
  orderType: 'LIMIT',
  quantity: 5,
  limitPrice: '900.0000',
  status: 'PENDING',
  statusReason: null,
  statusMessage: 'Pending until the market price reaches your limit.',
  reservedAmount: '4505.0000',
  reservedQuantity: 0,
  reservationState: 'HELD',
  placedAt: '2026-11-23T05:00:00.000Z',
  validUntil: '2026-11-30T05:00:00.000Z',
};

const EXECUTED_SELL = {
  id: 'exec-1',
  instrument: { id: 'inst-1', symbol: 'RELIANCE', exchange: 'NSE', name: 'Reliance Industries' },
  side: 'SELL',
  orderType: 'MARKET',
  quantity: 10,
  limitPrice: null,
  status: 'EXECUTED',
  statusReason: null,
  statusMessage: 'Executed.',
  reservedAmount: '0.0000',
  reservedQuantity: 10,
  reservationState: 'RELEASED',
  placedAt: '2026-11-22T05:00:00.000Z',
  executedAt: '2026-11-22T05:00:01.000Z',
  executionPrice: '1100.0000',
  netAmount: '10984.6480',
  totalCharges: '15.3520',
  executedWhileMarketClosed: true,
};

const REJECTED = {
  id: 'rej-1',
  instrument: { id: 'inst-2', symbol: 'TCS', exchange: 'NSE', name: 'Tata Consultancy' },
  side: 'BUY',
  orderType: 'MARKET',
  quantity: 100,
  limitPrice: null,
  status: 'REJECTED',
  statusReason: 'INSUFFICIENT_FUNDS',
  statusMessage: 'You do not have enough available balance for this order.',
  reservedAmount: '0.0000',
  reservedQuantity: 0,
  reservationState: 'NONE',
  placedAt: '2026-11-21T05:00:00.000Z',
  rejectedAt: '2026-11-21T05:00:01.000Z',
};

const SELL_TRADE = {
  id: 'trade-3',
  orderId: 'exec-1',
  side: 'SELL',
  quantity: 10,
  price: '1100.0000',
  turnover: '11000.0000',
  charges: [
    { code: 'BROKERAGE', side: 'SELL', label: 'Brokerage', amount: '5.0000' },
    { code: 'STT', side: 'SELL', label: 'STT', amount: '10.3520' },
  ],
  totalCharges: '15.3520',
  netAmount: '10984.6480',
  chargeSchedule: { id: 's1', version: 3, name: 'NSE Delivery' },
  costBasis: '10000.0000',
  allocatedBuyCharges: '142.2200',
  grossPnl: '1000.0000',
  netPnl: '842.4280',
  priceAsOf: '2026-11-22T05:00:00.000Z',
  executedWhileMarketClosed: true,
};

const BASE_ROUTES = [{ match: '/api/market/status', respond: ok({ state: 'closed' }) }];

function historyRoutes() {
  return [
    ...BASE_ROUTES,
    {
      match: '/api/orders?',
      method: 'GET',
      respond: ({ url }) => {
        if (url.includes('status=PENDING')) {
          return ok([PENDING_BUY], { page: 1, pageSize: 50, total: 1 });
        }
        if (url.includes('status=REJECTED')) {
          return ok([], { page: 1, pageSize: 20, total: 0 });
        }
        return ok([EXECUTED_SELL, REJECTED], { page: 1, pageSize: 20, total: 45 });
      },
    },
    {
      match: '/api/orders/',
      method: 'GET',
      respond: ok({ ...EXECUTED_SELL, trade: SELL_TRADE }),
    },
    {
      match: '/cancel',
      method: 'POST',
      respond: ok({ order: { ...PENDING_BUY, status: 'CANCELLED' } }),
    },
  ];
}

function renderOrders(route = '/orders') {
  installMatchMedia();
  const api = installApi(historyRoutes());
  renderWithProviders(<Orders />, { route });
  return api;
}

afterEach(() => {
  vi.useRealTimers();
});

describe('Orders — open orders', () => {
  it('lists PENDING orders and requests them from the PENDING filter', async () => {
    const api = renderOrders();

    expect((await screen.findAllByText('RELIANCE')).length).toBeGreaterThan(0);
    expect(screen.getByRole('tab', { name: 'Open orders' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getAllByText('Limit @ 900.00').length).toBeGreaterThan(0);
    expect(screen.getAllByText('₹4,505.00').length).toBeGreaterThan(0);

    const listCall = api
      .callsTo('/api/orders?', 'GET')
      .find((call) => call.url.includes('status=PENDING'));
    expect(listCall).toBeTruthy();
  });

  it('cancels after confirmation and refreshes balances', async () => {
    const api = renderOrders();
    const user = userEvent.setup();

    await screen.findByText('RELIANCE');
    await user.click(screen.getAllByRole('button', { name: 'Cancel' })[0]);

    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('Cancel this order?')).toBeInTheDocument();
    expect(
      within(dialog).getByText('The reserved virtual funds will be released.'),
    ).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Cancel order' }));

    await waitFor(() => expect(api.callsTo('/cancel', 'POST')).toHaveLength(1));
    expect(await screen.findByText('Order cancelled')).toBeInTheDocument();
  });

  it('handles a 409 because the order executed in the meantime', async () => {
    installMatchMedia();
    const api = installApi([
      ...BASE_ROUTES,
      {
        match: '/api/orders?',
        method: 'GET',
        respond: ({ url }) =>
          url.includes('status=PENDING')
            ? ok([PENDING_BUY], { page: 1, pageSize: 50, total: 1 })
            : ok([], { page: 1, pageSize: 20, total: 0 }),
      },
      {
        match: '/cancel',
        method: 'POST',
        respond: fail('This order can no longer be cancelled', 'ORDER_NOT_CANCELLABLE', 409),
      },
    ]);
    renderWithProviders(<Orders />, { route: '/orders' });

    const user = userEvent.setup();
    await screen.findAllByText('RELIANCE');
    await user.click(screen.getAllByRole('button', { name: 'Cancel' })[0]);
    await user.click(screen.getByRole('button', { name: 'Cancel order' }));

    expect(await screen.findByText('This order is no longer open')).toBeInTheDocument();
    expect(api.callsTo('/cancel', 'POST')).toHaveLength(1);
  });

  it('polls while visible and toasts when an order leaves the open set', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    installMatchMedia();

    let pending = [PENDING_BUY];
    installApi([
      ...BASE_ROUTES,
      {
        match: '/api/orders?',
        method: 'GET',
        respond: ({ url }) =>
          url.includes('status=PENDING')
            ? ok(pending, { page: 1, pageSize: 50, total: pending.length })
            : ok([], { page: 1, pageSize: 20, total: 0 }),
      },
    ]);
    renderWithProviders(<Orders />, { route: '/orders' });

    expect((await screen.findAllByText('RELIANCE')).length).toBeGreaterThan(0);

    pending = [];
    await act(async () => {
      await vi.advanceTimersByTimeAsync(16_000);
    });

    expect(await screen.findByText('Order executed')).toBeInTheDocument();
  });
});

describe('Orders — history', () => {
  it('loads the history tab from the URL with the terminal status whitelist', async () => {
    const api = renderOrders('/orders?tab=history');

    expect((await screen.findAllByText('Tata Consultancy')).length).toBeGreaterThan(0);
    const call = api
      .callsTo('/api/orders?', 'GET')
      .find((item) => item.url.includes('status=EXECUTED'));
    expect(call.url).toContain('status=EXECUTED%2CCANCELLED%2CREJECTED');
    expect(screen.getAllByText('Not enough available virtual funds.').length).toBeGreaterThan(0);
    expect(screen.getAllByText('₹10,984.65').length).toBeGreaterThan(0);
  });

  it('filters by status, side and date through the URL', async () => {
    const api = renderOrders('/orders?tab=history');
    const user = userEvent.setup();

    await screen.findAllByText('Tata Consultancy');
    await user.click(screen.getByRole('button', { name: 'Rejected' }));
    await waitFor(() =>
      expect(
        api.callsTo('/api/orders?', 'GET').some((call) => call.url.includes('status=REJECTED')),
      ).toBe(true),
    );

    expect(await screen.findByText('No orders match your filters.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));

    await waitFor(() =>
      expect(
        api
          .callsTo('/api/orders?', 'GET')
          .some((call) => call.url.includes('status=EXECUTED%2CCANCELLED')),
      ).toBe(true),
    );

    await user.click(screen.getByRole('button', { name: 'Sell' }));
    await waitFor(() =>
      expect(
        api.callsTo('/api/orders?', 'GET').some((call) => call.url.includes('side=SELL')),
      ).toBe(true),
    );

    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-01-01' } });
    await waitFor(() =>
      expect(
        api.callsTo('/api/orders?', 'GET').some((call) => call.url.includes('from=2026-01-01')),
      ).toBe(true),
    );
  });

  it('pages through history with the server page size', async () => {
    const api = renderOrders('/orders?tab=history');
    const user = userEvent.setup();

    expect(await screen.findByText('Page 1 of 3')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Next page' }));

    await waitFor(() =>
      expect(api.callsTo('/api/orders?', 'GET').some((call) => call.url.includes('page=2'))).toBe(
        true,
      ),
    );
  });

  it('opens an executed SELL detail from ?order= with charges and P&L', async () => {
    const api = renderOrders('/orders?tab=history&order=exec-1');

    expect(await screen.findByText('Profit & loss')).toBeInTheDocument();
    expect(api.callsTo('/api/orders/exec-1', 'GET')).toHaveLength(1);
    expect(screen.getByText('Charge schedule v3')).toBeInTheDocument();
    expect(screen.getByText('Executed while market closed')).toBeInTheDocument();
    expect(screen.getByText('Net P&L')).toBeInTheDocument();
    expect(screen.getByText(/842\.43/)).toBeInTheDocument();
    expect(screen.getAllByText('Executed').length).toBeGreaterThan(0);
  });

  it('shows a not-found message for an unknown order deep link', async () => {
    installMatchMedia();
    installApi([
      ...BASE_ROUTES,
      {
        match: '/api/orders?',
        method: 'GET',
        respond: ok([], { page: 1, pageSize: 20, total: 0 }),
      },
      {
        match: '/api/orders/missing',
        method: 'GET',
        respond: fail('Order not found', 'ORDER_NOT_FOUND', 404),
      },
    ]);
    renderWithProviders(<Orders />, { route: '/orders?tab=history&order=missing' });

    expect(await screen.findByText('This order could not be found.')).toBeInTheDocument();
  });
});
