import { screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { envelope, errorEnvelope, renderWithProviders } from '../../test/utils.jsx';
import { ProductsToolsList } from './ProductsToolsList.jsx';

const WALLET = {
  walletId: 'w1',
  currency: 'INR',
  availableBalance: '750000.0000',
  reservedBalance: '0.0000',
  totalBalance: '750000.0000',
  updatedAt: '2026-11-21T09:30:00.000Z',
};

afterEach(() => {
  window.localStorage.clear();
});

describe('ProductsToolsList', () => {
  it('renders only enabled in-scope trading-core shortcuts with wallet balance and open orders', async () => {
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
        if (target.includes('/api/wallet')) return Promise.resolve(envelope(WALLET));
        if (target.includes('/api/orders')) return Promise.resolve(envelope([], { total: 2 }));
        return Promise.resolve(envelope({ state: 'closed' }));
      }),
    );
    renderWithProviders(<ProductsToolsList />);

    expect(screen.getByRole('link', { name: /Virtual funds/ })).toHaveAttribute('href', '/wallet');
    expect(screen.getByRole('link', { name: /Watchlist/ })).toHaveAttribute('href', '/watchlist');
    expect(screen.getByRole('link', { name: /Orders/ })).toHaveAttribute('href', '/orders');
    expect(screen.getByRole('link', { name: /Brokerage & charges/ })).toHaveAttribute(
      'href',
      '/charges',
    );
    expect(screen.queryByRole('link', { name: /Price alerts/ })).toBeNull();
    expect(screen.queryByRole('link', { name: /Analytics/ })).toBeNull();
    expect(screen.queryByRole('link', { name: /Learn/ })).toBeNull();
    expect(screen.queryByRole('link', { name: /Quizzes/ })).toBeNull();

    expect(await screen.findByText('₹7,50,000.00')).toBeInTheDocument();
    expect(await screen.findByText('2 open')).toBeInTheDocument();
  });

  it('hides shortcuts whose module is disabled', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url) => {
        if (String(url).includes('/api/trading-core/modules')) {
          return Promise.resolve(envelope({ modules: ['market', 'wallet'], schedulerEnabled: false }));
        }
        if (String(url).includes('/api/wallet')) return Promise.resolve(envelope(WALLET));
        return Promise.resolve(envelope({}));
      }),
    );
    renderWithProviders(<ProductsToolsList />);

    await waitFor(() => expect(screen.queryByRole('link', { name: /Orders/ })).toBeNull());
    expect(screen.getByRole('link', { name: /Virtual funds/ })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Watchlist/ })).toBeNull();
  });

  it('hides the balance badge when the wallet request fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url) => {
        if (String(url).includes('/api/trading-core/modules')) {
          return Promise.resolve(
            envelope({ modules: ['market', 'wallet', 'charges'], schedulerEnabled: false }),
          );
        }
        return Promise.resolve(errorEnvelope('down'));
      }),
    );
    renderWithProviders(<ProductsToolsList />);

    expect(await screen.findByRole('link', { name: /Virtual funds/ })).toBeInTheDocument();
    expect(screen.queryByText(/₹/)).not.toBeInTheDocument();
  });
});
