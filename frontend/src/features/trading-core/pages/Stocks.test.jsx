import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { envelope, errorEnvelope, renderWithProviders } from '../test/utils.jsx';
import Stocks from './Stocks.jsx';

function stock(symbol, overrides = {}) {
  return {
    instrumentId: `${symbol}-id`,
    symbol,
    exchange: 'NSE',
    name: `${symbol} Limited`,
    instrumentType: 'equity',
    sector: 'Technology',
    price: '100.0000',
    change: '2.0000',
    changePercent: '2.0408',
    volume: 1200000,
    asOf: '2026-11-20T09:58:11.000Z',
    marketState: 'closed',
    isStale: false,
    sparkline: [98, 99, 100],
    ...overrides,
  };
}

function LocationProbe() {
  const location = useLocation();
  return <span data-testid="location">{`${location.pathname}${location.search}`}</span>;
}

function renderScreener(route = '/stocks') {
  return renderWithProviders(
    <>
      <Stocks />
      <LocationProbe />
    </>,
    { route },
  );
}

function installFetch({ rows = [stock('AAA'), stock('BBB')], total = 45, fail = false } = {}) {
  const stockCalls = [];
  const mock = vi.fn((url) => {
    const target = String(url);
    if (target.includes('/market/status')) return Promise.resolve(envelope({ state: 'closed' }));
    if (target.includes('/market/sectors')) {
      return Promise.resolve(envelope([{ sector: 'Technology', advancing: 1, declining: 0 }]));
    }
    if (target.includes('/market/stocks')) {
      stockCalls.push(new URL(target, 'http://x').searchParams);
      if (fail) return Promise.resolve(errorEnvelope('Screener down'));
      return Promise.resolve(envelope(rows, { total, page: 1, pageSize: 20 }));
    }
    return Promise.resolve(envelope([]));
  });
  vi.stubGlobal('fetch', mock);
  return { mock, stockCalls };
}

const location = () => screen.getByTestId('location').textContent;

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Stocks screener', () => {
  it('loads the default page with no sort params and shows the count', async () => {
    const { stockCalls } = installFetch();
    renderScreener();

    expect(await screen.findByText('45 stocks')).toBeInTheDocument();
    expect(screen.getAllByText('AAA Limited').length).toBeGreaterThan(0);
    expect(stockCalls[0].get('sort')).toBeNull();
    expect(stockCalls[0].get('page')).toBe('1');
  });

  it('falls back to defaults for invalid URL params', async () => {
    const { stockCalls } = installFetch();
    renderScreener('/stocks?sort=evil&order=sideways&page=-3');

    expect(await screen.findByText('45 stocks')).toBeInTheDocument();
    expect(stockCalls[0].get('sort')).toBeNull();
    expect(stockCalls[0].get('page')).toBe('1');
    expect(screen.getByText('Page 1 of 3')).toBeInTheDocument();
  });

  it('cycles a column through asc, desc and back to the default', async () => {
    const { stockCalls } = installFetch();
    renderScreener();

    await screen.findByText('45 stocks');
    const priceHeader = () =>
      within(screen.getByRole('table')).getByRole('button', { name: /Price/ });

    fireEvent.click(priceHeader());
    await waitFor(() => expect(location()).toContain('sort=price&order=asc'));
    await waitFor(() => expect(stockCalls.at(-1).get('sort')).toBe('price'));

    fireEvent.click(priceHeader());
    await waitFor(() => expect(location()).toContain('sort=price&order=desc'));
    await waitFor(() => expect(stockCalls.at(-1).get('order')).toBe('desc'));

    fireEvent.click(priceHeader());
    await waitFor(() => expect(location()).not.toContain('sort='));
  });

  it('debounces the search input into the URL and the request', async () => {
    const { stockCalls } = installFetch();
    renderScreener();

    await screen.findByText('45 stocks');
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search stocks' }), {
      target: { value: 'reliance' },
    });

    await waitFor(() => expect(location()).toContain('q=reliance'), { timeout: 1500 });
    await waitFor(() => expect(stockCalls.at(-1).get('q')).toBe('reliance'));
    expect(stockCalls.at(-1).get('page')).toBe('1');
  });

  it('paginates with server-side page changes', async () => {
    const { stockCalls } = installFetch();
    renderScreener();

    await screen.findByText('45 stocks');
    expect(screen.getByText('Page 1 of 3')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));

    await waitFor(() => expect(location()).toContain('page=2'));
    await waitFor(() => expect(stockCalls.at(-1).get('page')).toBe('2'));
    expect(screen.getByText('Page 2 of 3')).toBeInTheDocument();
  });

  it('shows a no-results state whose clear action resets the URL', async () => {
    installFetch({ rows: [], total: 0 });
    renderScreener('/stocks?q=zzzz&sector=Technology');

    expect(await screen.findByText('No stocks match your filters')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() => expect(location()).toBe('/stocks'));
  });

  it('shows an error with retry', async () => {
    installFetch({ fail: true });
    renderScreener();

    expect(
      await screen.findByText('Stocks could not be loaded.', {}, { timeout: 3000 }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });
});
