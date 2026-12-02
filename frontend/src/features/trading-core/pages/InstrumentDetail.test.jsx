import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { installMatchMedia } from '../test/apiMock.js';
import { envelope, jsonResponse, renderWithProviders } from '../test/utils.jsx';
import IndexDetail from './IndexDetail.jsx';
import Instrument from './Instrument.jsx';

vi.mock('../components/market/PriceChart.jsx', () => ({
  PriceChart: ({ instrumentId }) => <div data-testid="price-chart">{instrumentId}</div>,
}));

const EQUITY = {
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  symbol: 'RELIANCE',
  exchange: 'NSE',
  name: 'Reliance Industries Limited',
  instrumentType: 'equity',
  sector: 'Energy',
  industry: 'Oil & Gas Refining',
  currency: 'INR',
  isTradable: true,
  description:
    'Reliance Industries Limited is an Indian multinational conglomerate headquartered in Mumbai.',
  website: 'javascript:alert(1)',
  quote: {
    price: '1375.6000',
    change: '14.5000',
    changePercent: '1.0653',
    open: '1365.0000',
    high: '1380.0000',
    low: '1360.0000',
    previousClose: '1361.1000',
    volume: 1234567,
    marketState: 'closed',
    isStale: true,
    asOf: '2026-11-20T09:55:00.000Z',
  },
  stats: {
    fiftyTwoWeekHigh: '1500.0000',
    fiftyTwoWeekLow: null,
    fiftyTwoWeekFrom: '2025-11-24',
    fiftyTwoWeekTo: '2026-11-20',
  },
};

const INDEX = {
  ...EQUITY,
  id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  symbol: 'NIFTY50',
  name: 'NIFTY 50',
  instrumentType: 'index',
  isTradable: false,
  sector: null,
  industry: null,
  description: null,
  website: null,
  quote: { ...EQUITY.quote, price: '23914.1500', isStale: false },
};

function routeFor(kind) {
  return kind === 'index' ? '/indices/NIFTY50' : '/stocks/NSE/RELIANCE';
}

function renderPage(kind = 'equity') {
  installMatchMedia();
  return renderWithProviders(
    <Routes>
      <Route path="/stocks/:exchange/:symbol" element={<Instrument />} />
      <Route path="/indices/:symbol" element={<IndexDetail />} />
    </Routes>,
    { route: routeFor(kind) },
  );
}

function installFetch({ payload = EQUITY, failStatus = null, pending = false } = {}) {
  let resolvePending;
  const pendingPromise = new Promise((resolve) => {
    resolvePending = resolve;
  });

  vi.stubGlobal(
    'fetch',
    vi.fn((url) => {
      const target = String(url);
      if (target.includes('/api/trading-core/modules')) {
        return Promise.resolve(
          envelope({
            modules: ['market', 'wallet', 'charges', 'portfolio', 'trading', 'watchlist'],
            schedulerEnabled: true,
          }),
        );
      }
      if (target.includes('/api/market/status')) {
        return Promise.resolve(envelope({ state: 'closed' }));
      }
      if (target.includes('/api/watchlists/membership')) {
        return Promise.resolve(envelope({}));
      }
      if (target.includes('/api/watchlists')) {
        return Promise.resolve(envelope([]));
      }
      if (target.includes('/api/trading/config')) {
        return Promise.resolve(envelope({ mode: 'PRACTICE', priceBandPercent: '20' }));
      }
      if (target.includes('/api/wallet')) {
        return Promise.resolve(envelope({ availableBalance: '1000000.0000' }));
      }
      if (target.includes('/api/portfolio/holdings/by-instrument/')) {
        return Promise.resolve(envelope({ holding: null }));
      }
      if (target.includes('/api/orders')) {
        return Promise.resolve(envelope([], { page: 1, pageSize: 50, total: 0 }));
      }
      if (pending) return pendingPromise;
      if (failStatus) {
        return Promise.resolve(
          jsonResponse(
            {
              success: false,
              error: { code: 'INSTRUMENT_NOT_FOUND', message: 'Instrument not found' },
            },
            { status: failStatus },
          ),
        );
      }
      return Promise.resolve(envelope(payload));
    }),
  );

  return {
    resolve: () => resolvePending(envelope(payload)),
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Instrument detail', () => {
  it('shows a loading state while the instrument request is in flight', async () => {
    const { resolve } = installFetch({ pending: true });
    renderPage();

    expect(screen.getByText('Loading instrument…')).toBeInTheDocument();
    expect(screen.queryByTestId('price-chart')).toBeNull();

    resolve();
    expect(await screen.findByTestId('price-chart')).toBeInTheDocument();
  });

  it('shows the not-found state for a 404', async () => {
    installFetch({ failStatus: 404 });
    renderPage();

    expect(await screen.findByText('Instrument not found')).toBeInTheDocument();
  });

  it('shows an error with retry for other failures', async () => {
    installFetch({ failStatus: 500 });
    renderPage();

    expect(
      await screen.findByText('Could not load this instrument', {}, { timeout: 3000 }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('renders stats with em-dash fallbacks, watchlist toggle without alerts, and clamped About text', async () => {
    installFetch();
    renderPage();

    expect(await screen.findByTestId('price-chart')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Reliance Industries Limited' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Watchlist' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /alert/i })).toBeNull();
    expect(screen.getAllByText('Delayed data').length).toBeGreaterThan(0);

    expect(screen.getByText('1,500.00')).toBeInTheDocument();
    expect(screen.getAllByText('—').length).toBeGreaterThan(0);
    expect(screen.getByText('52 weeks to 2026-11-20')).toBeInTheDocument();
    expect(screen.getAllByText('Energy').length).toBeGreaterThan(0);

    const readMore = screen.getByRole('button', { name: 'Read more' });
    expect(readMore).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(readMore);
    expect(screen.getByRole('button', { name: 'Read less' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );

    expect(screen.queryByRole('link', { name: /Visit website/ })).toBeNull();
  });

  it('renders the index variant with Watchlist toggle, without About or TradePanel', async () => {
    installFetch({ payload: INDEX });
    renderPage('index');

    expect(await screen.findByTestId('price-chart')).toBeInTheDocument();
    expect(screen.getByText('NIFTY 50')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Watchlist' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /^About/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Review buy order/ })).toBeNull();
    expect(screen.queryByText('Volume')).toBeNull();
    expect(screen.queryByText('Sector')).toBeNull();
    expect(screen.queryByText('Industry')).toBeNull();

    await waitFor(() => expect(document.title).toBe('NIFTY 50 · TradeWise'));
  });
});
