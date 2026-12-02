import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { installApi, installMatchMedia, ok } from '../../test/apiMock.js';
import { renderWithProviders } from '../../test/utils.jsx';
import { InstrumentOpenOrders, YourPositionCard } from './InstrumentCards.jsx';
import { ProductsToolsList } from '../../components/market/ProductsToolsList.jsx';

const WALLET = {
  walletId: 'w1',
  currency: 'INR',
  availableBalance: '900000.0000',
  reservedBalance: '0.0000',
  totalBalance: '900000.0000',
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

const PENDING = {
  id: 'pending-1',
  instrument: { id: 'inst-1', symbol: 'RELIANCE', exchange: 'NSE', name: 'Reliance Industries' },
  side: 'BUY',
  orderType: 'LIMIT',
  quantity: 2,
  limitPrice: '900.0000',
  status: 'PENDING',
  reservedAmount: '1805.0000',
  reservedQuantity: 0,
  reservationState: 'HELD',
  placedAt: '2026-11-23T05:00:00.000Z',
  validUntil: '2026-11-30T05:00:00.000Z',
};

describe('YourPositionCard', () => {
  it('shows quantity, reserved shares, invested value and P&L', () => {
    installMatchMedia();
    const onSell = vi.fn();
    renderWithProviders(<YourPositionCard holding={HOLDING} onSell={onSell} />);

    expect(screen.getByRole('heading', { name: 'Your position' })).toBeInTheDocument();
    expect(screen.getByText(/14 shares/)).toHaveTextContent('(2 reserved)');
    expect(screen.getByText('₹664.69')).toBeInTheDocument();
    expect(screen.getByText('₹14,000.00')).toBeInTheDocument();
    expect(screen.getByText(/4,694\.34/)).toBeInTheDocument();
    expect(screen.getByText('(50.45%)')).toBeInTheDocument();
  });

  it('renders nothing without a holding', () => {
    renderWithProviders(<YourPositionCard holding={null} />);
    expect(screen.queryByRole('heading', { name: 'Your position' })).toBeNull();
  });
});

describe('InstrumentOpenOrders', () => {
  it('lists pending orders for one instrument and cancels with confirmation', async () => {
    installMatchMedia();
    const api = installApi([
      { match: '/api/market/status', respond: ok({ state: 'closed' }) },
      { match: '/api/orders?', respond: ok([PENDING], { page: 1, pageSize: 50, total: 1 }) },
      {
        match: '/cancel',
        method: 'POST',
        respond: ok({ order: { ...PENDING, status: 'CANCELLED' } }),
      },
    ]);
    renderWithProviders(<InstrumentOpenOrders instrumentId="inst-1" />);

    const user = userEvent.setup();
    expect(await screen.findByRole('heading', { name: 'Open orders' })).toBeInTheDocument();
    expect(screen.getByText('Limit @ 900.00')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByText('Cancel this order?')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel order' }));

    await waitFor(() => expect(api.callsTo('/cancel', 'POST')).toHaveLength(1));
    expect(await screen.findByText('Order cancelled')).toBeInTheDocument();
  });
});

describe('ProductsToolsList orders badge', () => {
  function setup(total) {
    installMatchMedia();
    return installApi([
      {
        match: '/api/trading-core/modules',
        respond: ok({ modules: ['market', 'wallet', 'charges', 'trading', 'watchlist'] }),
      },
      { match: '/api/wallet', respond: ok(WALLET) },
      { match: '/api/market/status', respond: ok({ state: 'open' }) },
      {
        match: '/api/orders?',
        respond:
          total === 'error'
            ? {
                ok: false,
                status: 500,
                json: async () => ({ success: false, error: { code: 'X', message: 'boom' } }),
                text: async () =>
                  JSON.stringify({ success: false, error: { code: 'X', message: 'boom' } }),
              }
            : ok([], { page: 1, pageSize: 1, total }),
      },
    ]);
  }

  it('shows "0 open" when nothing is pending', async () => {
    setup(0);
    renderWithProviders(<ProductsToolsList />);
    expect(await screen.findByText('0 open')).toBeInTheDocument();
  });

  it('shows the pending count', async () => {
    setup(3);
    renderWithProviders(<ProductsToolsList />);
    expect(await screen.findByText('3 open')).toBeInTheDocument();
  });

  it('hides the badge when the count request fails', async () => {
    setup('error');
    renderWithProviders(<ProductsToolsList />);
    await waitFor(() => expect(screen.getByText('Orders')).toBeInTheDocument());
    expect(screen.queryByText(/open$/)).toBeNull();
  });
});
