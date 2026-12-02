import { describe, expect, it, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { MarketLayout } from './MarketLayout.jsx';
import { ValueVisibilityToggle } from './components/ui/ValueVisibilityToggle.jsx';

function envelope(data, meta = {}) {
  return Promise.resolve({
    ok: true,
    status: 200,
    statusText: 'OK',
    json: async () => ({ success: true, data, meta }),
  });
}

function renderLayout({
  route = '/explore',
  modules = ['market', 'wallet', 'charges', 'portfolio', 'trading', 'watchlist'],
} = {}) {
  window.localStorage.clear();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url) => {
      const target = String(url);
      if (target.includes('/api/trading-core/modules')) {
        return envelope({ modules, schedulerEnabled: false });
      }
      if (target.includes('/api/wallet')) {
        return envelope({
          walletId: 'w1',
          availableBalance: '987654.0000',
          reservedBalance: '0.0000',
          totalBalance: '987654.0000',
        });
      }
      if (target.includes('/api/market/indices')) {
        return envelope([], { marketState: 'closed' });
      }
      return envelope({
        exchange: 'NSE',
        state: 'closed',
        isOpen: false,
        timezone: 'Asia/Kolkata',
        asOf: null,
      });
    }),
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[route]}>
        <Routes>
          <Route element={<MarketLayout />}>
            <Route path="/explore" element={<div>explore page</div>} />
            <Route path="/stocks" element={<div>stocks page</div>} />
            <Route path="/holdings" element={<div>holdings page</div>} />
            <Route path="/portfolio/analysis" element={<div>analysis page</div>} />
            <Route path="/positions" element={<div>positions page</div>} />
            <Route path="/orders" element={<div>orders page</div>} />
            <Route path="/watchlist" element={<div>watchlist page</div>} />
            <Route
              path="/wallet"
              element={
                <div>
                  wallet page
                  <ValueVisibilityToggle />
                </div>
              }
            />
            <Route path="/charges" element={<div>charges page</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  window.localStorage.clear();
  vi.unstubAllGlobals();
});

describe('MarketLayout', () => {
  it('renders the tc-root scope and an in-scope portal root', () => {
    const { container } = renderLayout();
    const root = container.querySelector('.tc-root[data-trading-core]');
    expect(root).toBeInTheDocument();
    const portal = root.querySelector('#tc-portal-root');
    expect(portal).toBeInTheDocument();
    expect(portal).toHaveClass('tc-root');
  });

  it('adds the Ctrl+K listener on mount and removes it on unmount', async () => {
    const { unmount } = renderLayout();
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true });
    await waitFor(() =>
      expect(screen.getByRole('dialog', { name: /search stocks and indices/i })).toBeInTheDocument(),
    );

    unmount();
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true });
    expect(screen.queryByRole('dialog', { name: /search stocks and indices/i })).not.toBeInTheDocument();
  });

  it('activates the matching section tab including /portfolio/analysis under Holdings', () => {
    renderLayout({ route: '/portfolio/analysis' });
    const tablist = screen.getByRole('tablist', { name: 'Market sections' });
    expect(tablist).toHaveClass('overflow-x-auto');
    expect(within(tablist).getByRole('tab', { name: 'Holdings' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(within(tablist).getByRole('tab', { name: 'Explore' })).toHaveAttribute(
      'aria-selected',
      'false',
    );
  });

  it('supports arrow, Home, and End keys on the scrollable section tablist', async () => {
    renderLayout({ route: '/explore' });
    const tablist = screen.getByRole('tablist', { name: 'Market sections' });
    const explore = within(tablist).getByRole('tab', { name: 'Explore' });
    explore.focus();

    fireEvent.keyDown(tablist, { key: 'ArrowRight' });
    expect(await screen.findByText('stocks page')).toBeInTheDocument();

    fireEvent.keyDown(tablist, { key: 'End' });
    expect(await screen.findByText('charges page')).toBeInTheDocument();

    fireEvent.keyDown(tablist, { key: 'Home' });
    expect(await screen.findByText('explore page')).toBeInTheDocument();
  });

  it('renders BalanceChip with wallet balance, hides when wallet disabled, and respects visibility toggle', async () => {
    renderLayout({ route: '/wallet' });
    const chip = await screen.findByRole('link', { name: 'Virtual funds' });
    expect(chip).toHaveAttribute('href', '/wallet');
    expect(await within(chip).findByText('₹9,87,654.00')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Hide amounts' }));
    expect(within(chip).getByText('••••')).toBeInTheDocument();
  });

  it('hides disabled module tabs and BalanceChip when wallet module is disabled', async () => {
    renderLayout({ route: '/explore', modules: ['market'] });
    await waitFor(() => {
      expect(screen.queryByRole('link', { name: 'Virtual funds' })).toBeNull();
    });
    const tablist = screen.getByRole('tablist', { name: 'Market sections' });
    expect(within(tablist).getByRole('tab', { name: 'Explore' })).toBeInTheDocument();
    expect(within(tablist).queryByRole('tab', { name: 'Orders' })).toBeNull();
  });
});
