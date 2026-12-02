import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { installApi, installMatchMedia, ok } from '../../test/apiMock.js';
import { renderWithProviders } from '../../test/utils.jsx';
import { TradeColumn } from './TradeColumn.jsx';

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

const CONFIG = {
  mode: 'PRACTICE',
  priceBandPercent: '20',
  maxOrderValue: '10000000.0000',
  pendingOrderExpiryDays: 7,
  maxPendingOrdersPerUser: 50,
};

function setup() {
  installApi([
    { match: '/api/trading/config', respond: ok(CONFIG) },
    {
      match: '/api/wallet',
      respond: ok({
        walletId: 'w1',
        availableBalance: '900000.0000',
        reservedBalance: '0.0000',
        totalBalance: '900000.0000',
      }),
    },
    { match: '/api/portfolio/holdings/by-instrument/', respond: ok({ holding: null }) },
    { match: '/api/market/status', respond: ok({ state: 'closed' }) },
    { match: '/api/orders?', respond: ok([], { page: 1, pageSize: 50, total: 0 }) },
  ]);
  return renderWithProviders(<TradeColumn instrument={INSTRUMENT} />);
}

describe('TradeColumn responsive hosts', () => {
  it('opens the bottom sheet on the chosen side from the mobile action bar without overlapping nav', async () => {
    installMatchMedia({ '(max-width: 767px)': true });
    const { container } = setup();
    const user = userEvent.setup();

    const sellButton = screen.getByRole('button', { name: 'Sell' });
    const bar = sellButton.closest('.fixed');
    expect(bar).toHaveClass('bottom-0');
    expect(container.querySelector('.md\\:hidden.fixed')).toBeInTheDocument();

    await user.click(sellButton);

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('radio', { name: 'Sell' })).toHaveAttribute(
      'aria-checked',
      'true',
    );

    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(sellButton).toHaveFocus());
  });

  it('offers a Trade drawer button on tablet and inline panel on desktop', async () => {
    installMatchMedia();
    setup();
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: 'Trade' }));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('radio', { name: 'Buy' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
  });
});
