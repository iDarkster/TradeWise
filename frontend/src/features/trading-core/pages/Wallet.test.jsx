import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { envelope, errorEnvelope, renderWithProviders } from '../test/utils.jsx';
import Wallet from './Wallet.jsx';

const WALLET = {
  walletId: '11111111-1111-4111-8111-aaaaaaaaaaaa',
  currency: 'INR',
  availableBalance: '999000.5000',
  reservedBalance: '1000.0000',
  totalBalance: '1000000.5000',
  updatedAt: '2026-11-21T09:30:00.000Z',
};

const INITIAL_ENTRY = {
  id: 'entry-1',
  entryType: 'INITIAL_CREDIT',
  availableDelta: '1000000.0000',
  reservedDelta: '0.0000',
  availableAfter: '1000000.0000',
  reservedAfter: '0.0000',
  description: 'Initial virtual balance',
  referenceType: 'system',
  referenceId: null,
  createdAt: '2026-11-20T04:00:00.000Z',
};

const DEBIT_ENTRY = {
  id: 'entry-2',
  entryType: 'ADMIN_DEBIT',
  availableDelta: '-1000.0000',
  reservedDelta: '0.0000',
  availableAfter: '999000.0000',
  reservedAfter: '0.0000',
  description: 'Funds removed by admin',
  referenceType: 'admin_adjustment',
  referenceId: 'user-1',
  createdAt: '2026-11-21T09:30:00.000Z',
};

const HISTORY = { data: [DEBIT_ENTRY, INITIAL_ENTRY], meta: { page: 1, pageSize: 20, total: 2 } };

function installFetch({
  wallet = WALLET,
  history = HISTORY,
  failWallet = false,
  failHistory = false,
} = {}) {
  const calls = [];
  const mock = vi.fn((url) => {
    const target = String(url);
    calls.push(target);

    if (target.includes('/api/wallet/transactions')) {
      if (failHistory) return Promise.resolve(errorEnvelope('History down'));
      return Promise.resolve(envelope(history.data, history.meta));
    }
    if (target.includes('/api/wallet')) {
      if (failWallet) return Promise.resolve(errorEnvelope('Wallet down'));
      return Promise.resolve(envelope(wallet));
    }
    return Promise.resolve(envelope(null));
  });
  vi.stubGlobal('fetch', mock);
  return { mock, calls };
}

afterEach(() => {
  window.localStorage.clear();
});

describe('Virtual funds page', () => {
  it('shows skeletons, then balances and the ledger', async () => {
    installFetch();

    renderWithProviders(<Wallet />);

    expect(screen.getByRole('heading', { name: 'Virtual funds' })).toBeInTheDocument();
    expect(screen.getByText('Loading your virtual funds…')).toBeInTheDocument();
    expect(screen.getByText('Loading transactions…')).toBeInTheDocument();

    expect(await screen.findByText('₹9,99,000.50')).toBeInTheDocument();
    expect(screen.getByText('₹1,000.00')).toBeInTheDocument();
    expect(screen.getAllByText('₹10,00,000.50')).toHaveLength(2);

    expect((await screen.findAllByText('Initial virtual funds')).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Funds removed by admin').length).toBeGreaterThan(0);
    expect(screen.getAllByText('−₹1,000.00')[0]).toHaveClass('text-danger-text');
    expect(screen.getAllByText('—').length).toBeGreaterThan(0);
    expect(screen.getAllByText('21 Nov 2026, 15:00').length).toBeGreaterThan(0);
  });

  it('shows an error with retry for both sections', async () => {
    installFetch({ failWallet: true, failHistory: true });

    renderWithProviders(<Wallet />);

    expect(
      await screen.findByText('Your virtual funds could not be loaded.', {}, { timeout: 3000 }),
    ).toBeInTheDocument();
    expect(
      await screen.findByText('Your transactions could not be loaded.', {}, { timeout: 3000 }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Retry' }).length).toBeGreaterThanOrEqual(2);
  });

  it('renders the empty state, and a filtered empty state with clear filters', async () => {
    installFetch({ history: { data: [], meta: { page: 1, pageSize: 20, total: 0 } } });

    const view = renderWithProviders(<Wallet />);
    expect(await screen.findByText('No transactions yet')).toBeInTheDocument();
    view.unmount();

    installFetch({ history: { data: [], meta: { page: 1, pageSize: 20, total: 0 } } });
    renderWithProviders(<Wallet />, { route: '/wallet?filter=orders' });

    expect(await screen.findByText('No transactions match your filters')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Clear filters' })).toBeInTheDocument();
  });

  it('sends the right type groups for the filter chips', async () => {
    const { calls } = installFetch();
    renderWithProviders(<Wallet />);

    await screen.findAllByText('Initial virtual funds');
    expect(calls.some((url) => url.includes('/api/wallet/transactions'))).toBe(true);

    await userEvent.click(screen.getByRole('button', { name: 'Funds added' }));
    await waitFor(() =>
      expect(calls.some((url) => url.includes('types=INITIAL_CREDIT%2CADMIN_CREDIT'))).toBe(true),
    );

    await userEvent.click(screen.getByRole('button', { name: 'Orders' }));
    await waitFor(() =>
      expect(calls.some((url) => url.includes('types=ORDER_RESERVE'))).toBe(true),
    );

    await userEvent.click(screen.getByRole('button', { name: 'All' }));
    await waitFor(() => {
      const latest = calls.filter((url) => url.includes('/api/wallet/transactions')).at(-1);
      expect(latest).not.toContain('types=');
    });
  });

  it('validates the date range and skips the request when it is inverted', async () => {
    const { calls } = installFetch();
    renderWithProviders(<Wallet />, { route: '/wallet?from=2026-11-21&to=2026-11-01' });

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'From date must be on or before the to date.',
    );
    const historyCalls = calls.filter((url) => url.includes('/api/wallet/transactions'));
    expect(historyCalls).toHaveLength(0);

    fireEvent.change(screen.getByLabelText('To date'), { target: { value: '2026-11-25' } });

    await waitFor(() =>
      expect(
        calls.some((url) => url.includes('from=2026-11-21') && url.includes('to=2026-11-25')),
      ).toBe(true),
    );
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('paginates through the URL', async () => {
    const bigHistory = {
      data: [DEBIT_ENTRY],
      meta: { page: 1, pageSize: 20, total: 45 },
    };
    const { calls } = installFetch({ history: bigHistory });

    renderWithProviders(<Wallet />);

    expect(await screen.findByText('Page 1 of 3')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Next page' }));

    await waitFor(() => expect(calls.some((url) => url.includes('page=2'))).toBe(true));
    expect(await screen.findByText('Page 2 of 3')).toBeInTheDocument();
    expect(screen.getByText('Showing 21–21 of 45')).toBeInTheDocument();
  });

  it('explains reserved funds in a popover', async () => {
    installFetch();
    renderWithProviders(<Wallet />);

    await screen.findByText('₹9,99,000.50');
    await userEvent.click(screen.getByRole('button', { name: 'About reserved funds' }));

    expect(
      screen.getByText(
        'Funds held for your pending buy orders. They return to Available if an order is cancelled.',
      ),
    ).toBeInTheDocument();
  });

  it('masks balances and ledger amounts with the eye toggle', async () => {
    installFetch();
    renderWithProviders(<Wallet />);

    expect(await screen.findByText('₹9,99,000.50')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Hide amounts' }));

    expect(screen.queryByText('₹9,99,000.50')).not.toBeInTheDocument();
    expect(screen.queryByText('−₹1,000.00')).not.toBeInTheDocument();
    expect(screen.getAllByText('Amount hidden').length).toBeGreaterThan(3);
  });
});
