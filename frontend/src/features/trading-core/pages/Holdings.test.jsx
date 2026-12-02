import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { installApi, installMatchMedia, ok } from '../test/apiMock.js';
import { renderWithProviders } from '../test/utils.jsx';
import Holdings from './Holdings.jsx';

const RELIANCE = {
  instrument: {
    id: 'inst-1',
    symbol: 'RELIANCE',
    exchange: 'NSE',
    name: 'Reliance Industries',
    sector: 'Energy',
    currency: 'INR',
  },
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
  asOf: '2026-11-23T05:00:00.000Z',
  isStale: false,
};

const TCS = {
  instrument: {
    id: 'inst-2',
    symbol: 'TCS',
    exchange: 'NSE',
    name: 'Tata Consultancy',
    sector: 'Technology',
    currency: 'INR',
  },
  quantity: 5,
  reservedQuantity: 0,
  availableQuantity: 5,
  avgPrice: '4000.0000',
  investedAmount: '20000.0000',
  currentPrice: '3800.0000',
  currentValue: '19000.0000',
  unrealizedPnl: '-1000.0000',
  unrealizedPnlPercent: '-5.0000',
  dayChange: '-20.0000',
  dayChangePercent: '-0.5200',
  asOf: '2026-11-23T05:00:00.000Z',
  isStale: false,
};

const SUMMARY = {
  investedAmount: '29305.6600',
  currentValue: '33000.0000',
  unrealizedPnl: '3694.3400',
  unrealizedPnlPercent: '12.6063',
  dayChange: '340.0000',
  dayChangePercent: '1.0400',
  realizedPnl: '842.4280',
  totalChargesPaid: '157.5720',
  holdingsCount: 2,
  wallet: {
    availableBalance: '900000.0000',
    reservedBalance: '0.0000',
    totalBalance: '900000.0000',
  },
  tradingMode: 'PRACTICE',
  asOf: '2026-11-23T05:00:00.000Z',
  isStale: false,
  incompleteValuation: false,
};

const CONFIG = {
  mode: 'PRACTICE',
  priceBandPercent: '20',
  maxOrderValue: '10000000.0000',
  pendingOrderExpiryDays: 7,
  maxPendingOrdersPerUser: 50,
};

function routes({
  holdings = [RELIANCE, TCS],
  summary = SUMMARY,
  meta = { asOf: '2026-11-23T05:00:00.000Z', isStale: false, incompleteValuation: false, count: 2 },
} = {}) {
  return [
    { match: '/api/portfolio/holdings/by-instrument/', respond: ok({ holding: RELIANCE }) },
    {
      match: '/api/portfolio/holdings',
      respond: ok(holdings, { ...meta, count: holdings.length }),
    },
    { match: '/api/portfolio/summary', respond: ok(summary) },
    { match: '/api/wallet', respond: ok(SUMMARY.wallet) },
    { match: '/api/market/status', respond: ok({ state: 'closed' }) },
    {
      match: '/api/market/quotes',
      respond: ok(
        [
          {
            instrumentId: 'inst-1',
            price: '1000.0000',
            change: '10.0000',
            changePercent: '1.0101',
            marketState: 'closed',
            isStale: false,
            asOf: '2026-11-23T05:00:00.000Z',
          },
        ],
        { sparklines: { 'inst-1': [900, 920, 940, 980, 1000] } },
      ),
    },
    { match: '/api/trading/config', respond: ok(CONFIG) },
    { match: '/api/orders?', respond: ok([], { page: 1, pageSize: 20, total: 0 }) },
  ];
}

function renderHoldings(route = '/holdings', options = {}) {
  installMatchMedia(options.matchMedia);
  const api = installApi(routes(options));
  renderWithProviders(<Holdings />, { route });
  return api;
}

describe('Holdings page', () => {
  it('renders the summary, staleness caption and the sortable table', async () => {
    renderHoldings();

    expect(await screen.findByText('Holdings (2)')).toBeInTheDocument();
    expect(screen.getAllByText('₹33,000.00').length).toBeGreaterThan(0);
    expect(screen.getByText('Invested value')).toBeInTheDocument();
    expect(screen.getByText('1D returns')).toBeInTheDocument();
    expect(screen.getByText('Total returns')).toBeInTheDocument();
    expect(screen.getByText(/Realised P&L:/)).toBeInTheDocument();

    expect((await screen.findAllByText('Reliance Industries')).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/14 shares · Avg 664.69/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/2 reserved/).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Reliance Industries')).toBeTruthy();
  });

  it('masks amounts with the global visibility toggle', async () => {
    renderHoldings();
    const user = userEvent.setup();

    await screen.findByText('Holdings (2)');
    await user.click(screen.getByRole('button', { name: 'Hide amounts' }));

    expect(screen.getAllByText('••••').length).toBeGreaterThan(0);
  });

  it('shows the stale/incomplete valuation banner', async () => {
    renderHoldings('/holdings', {
      meta: {
        asOf: '2026-11-23T05:00:00.000Z',
        isStale: true,
        incompleteValuation: true,
        count: 2,
      },
      summary: { ...SUMMARY, isStale: true, incompleteValuation: true },
    });

    expect(
      (
        await screen.findAllByText(
          /Some prices are delayed or unavailable, so totals may be incomplete./,
        )
      ).length,
    ).toBeGreaterThan(0);
  });

  it('cycles the sort header through asc, desc and none', async () => {
    renderHoldings();
    const user = userEvent.setup();

    await screen.findByText('Holdings (2)');
    const header = screen.getByRole('columnheader', { name: /Company/ });
    expect(header).toHaveAttribute('aria-sort', 'none');

    const button = within(header).getByRole('button', { name: /Company/ });
    await user.click(button);
    expect(header).toHaveAttribute('aria-sort', 'ascending');
    await user.click(button);
    expect(header).toHaveAttribute('aria-sort', 'descending');
    await user.click(button);
    expect(header).toHaveAttribute('aria-sort', 'none');
  });

  it('selects a row and loads that stock in the trade panel', async () => {
    const api = renderHoldings();
    await screen.findAllByText('Reliance Industries');
    const row = screen
      .getAllByRole('row')
      .find((item) => item.textContent.includes('Reliance Industries'));
    fireEvent.click(row);

    await waitFor(() =>
      expect(screen.getAllByRole('button', { name: 'Review buy order' }).length).toBeGreaterThan(0),
    );
    expect(api.callsTo('/api/portfolio/holdings/by-instrument/inst-1').length).toBeGreaterThan(0);
  });

  it('shows the empty state and keeps the balance footer', async () => {
    renderHoldings('/holdings', { holdings: [], summary: { ...SUMMARY, holdingsCount: 0 } });

    expect(await screen.findByText('No holdings yet')).toBeInTheDocument();
    expect(screen.getAllByText(/Virtual balance:/).length).toBeGreaterThan(0);
    expect(screen.getByText('Select a stock to get started')).toBeInTheDocument();
  });

  it('drops a selection whose holding was fully sold', async () => {
    renderHoldings('/holdings?symbol=NSE:RELIANCE', {
      holdings: [],
      summary: { ...SUMMARY, holdingsCount: 0 },
    });

    expect(await screen.findByText('Select a stock to get started')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Review buy order' })).toBeNull();
  });

  it('opens the bottom sheet on mobile when a holding is tapped', async () => {
    renderHoldings('/holdings', {
      matchMedia: { '(max-width: 767px)': true },
    });
    const user = userEvent.setup();

    await screen.findAllByText('Reliance Industries');
    await user.click(screen.getAllByRole('button', { name: /RELIANCE/ })[0]);

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Trade')).toBeInTheDocument();
    expect(
      within(dialog).getAllByRole('button', { name: 'Review buy order' }).length,
    ).toBeGreaterThan(0);
  });
});
