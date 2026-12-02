import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { installApi, ok } from '../../test/apiMock.js';
import { renderWithProviders } from '../../test/utils.jsx';
import { AddToWatchlistButton } from './AddToWatchlistButton.jsx';

const INSTRUMENT = {
  id: 'inst-1',
  symbol: 'RELIANCE',
  exchange: 'NSE',
  name: 'Reliance Industries',
  instrumentType: 'equity',
};

const LISTS = [
  { id: 'w1', name: 'My Watchlist', isDefault: true, itemCount: 1 },
  { id: 'w2', name: 'Ideas', isDefault: false, itemCount: 0 },
];

function routes({
  lists = LISTS,
  membership = { 'inst-1': ['w1'] },
  addStatus = 201,
  removeStatus = 200,
} = {}) {
  return [
    { match: '/api/watchlists/membership', respond: ok(membership) },
    {
      match: '/api/watchlists/w2/items',
      method: 'POST',
      respond:
        addStatus === 201
          ? ok({ item: { itemId: 'i2', instrument: INSTRUMENT }, alreadyPresent: false })
          : {
              ok: false,
              status: addStatus,
              json: async () => ({
                success: false,
                error: { code: 'WATCHLIST_FULL', message: 'Full' },
              }),
              text: async () =>
                JSON.stringify({
                  success: false,
                  error: { code: 'WATCHLIST_FULL', message: 'Full' },
                }),
            },
    },
    {
      match: '/api/watchlists/w1/items/inst-1',
      method: 'DELETE',
      respond:
        removeStatus === 200
          ? ok({ removed: true })
          : {
              ok: false,
              status: removeStatus,
              json: async () => ({ success: false, error: { code: 'SERVER', message: 'Nope' } }),
              text: async () =>
                JSON.stringify({ success: false, error: { code: 'SERVER', message: 'Nope' } }),
            },
    },
    {
      match: '/api/watchlists/w9/items',
      method: 'POST',
      respond: ok({ item: { itemId: 'i9', instrument: INSTRUMENT }, alreadyPresent: false }),
    },
    {
      match: '/api/watchlists',
      method: 'POST',
      respond: ok({ id: 'w9', name: 'Breakouts', isDefault: false, itemCount: 0 }, undefined),
    },
    {
      match: '/api/watchlists',
      method: 'GET',
      respond: ok(lists, { maxWatchlists: 10, maxItemsPerWatchlist: 50 }),
    },
    { match: '/api/market/status', respond: ok({ state: 'closed' }) },
  ];
}

async function openPopover(user) {
  const trigger = screen.getByRole('button', { name: 'Watchlist' });
  await user.click(trigger);
  const dialog = await screen.findByRole('dialog', { name: 'Add to watchlist' });
  return { trigger, dialog };
}

describe('AddToWatchlistButton', () => {
  it('reflects membership and opens the list of watchlists', async () => {
    installApi(routes());
    const user = userEvent.setup();
    renderWithProviders(<AddToWatchlistButton instrument={INSTRUMENT} />);

    const trigger = await screen.findByRole('button', { name: 'Watchlist' });
    await waitFor(() => expect(trigger).toHaveAttribute('aria-pressed', 'true'));

    const { dialog } = await openPopover(user);
    expect(within(dialog).getByText('Default')).toBeInTheDocument();
    expect(
      within(dialog).getByRole('checkbox', { name: 'Remove from My Watchlist' }),
    ).toBeChecked();
    expect(within(dialog).getByRole('checkbox', { name: 'Add to Ideas' })).not.toBeChecked();
  });

  it('adds and removes optimistically with toasts', async () => {
    const api = installApi(routes());
    const user = userEvent.setup();
    renderWithProviders(<AddToWatchlistButton instrument={INSTRUMENT} />);

    await screen.findByRole('button', { name: 'Watchlist' });
    const { dialog } = await openPopover(user);

    await user.click(within(dialog).getByRole('checkbox', { name: 'Add to Ideas' }));
    expect(await screen.findByText('Added to Ideas')).toBeInTheDocument();
    expect(api.callsTo('/api/watchlists/w2/items', 'POST')).toHaveLength(1);
    expect(api.callsTo('/api/watchlists/w2/items', 'POST')[0].body).toEqual({
      instrumentId: 'inst-1',
    });

    await user.click(within(dialog).getByRole('checkbox', { name: 'Remove from My Watchlist' }));
    expect(await screen.findByText('Removed from My Watchlist')).toBeInTheDocument();
    expect(api.callsTo('/api/watchlists/w1/items/inst-1', 'DELETE')).toHaveLength(1);
  });

  it('creates a list inline and adds the instrument to it', async () => {
    const api = installApi(routes());
    const user = userEvent.setup();
    renderWithProviders(<AddToWatchlistButton instrument={INSTRUMENT} />);

    await screen.findByRole('button', { name: 'Watchlist' });
    const { dialog } = await openPopover(user);

    await user.click(within(dialog).getByRole('button', { name: /New watchlist/ }));
    await user.type(within(dialog).getByLabelText('New watchlist name'), 'Breakouts');
    await user.click(within(dialog).getByRole('button', { name: 'Create' }));

    expect(await screen.findByText('Added to Breakouts')).toBeInTheDocument();
    expect(api.callsTo('/api/watchlists', 'POST')[0].body).toEqual({ name: 'Breakouts' });
    expect(api.callsTo('/api/watchlists/w9/items', 'POST')[0].body).toEqual({
      instrumentId: 'inst-1',
    });
  });

  it('shows validation for an empty new-list name', async () => {
    installApi(routes());
    const user = userEvent.setup();
    renderWithProviders(<AddToWatchlistButton instrument={INSTRUMENT} />);

    await screen.findByRole('button', { name: 'Watchlist' });
    const { dialog } = await openPopover(user);
    await user.click(within(dialog).getByRole('button', { name: /New watchlist/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Create' }));

    expect(await within(dialog).findByText('Enter a watchlist name')).toBeInTheDocument();
  });

  it('disables creation at the list limit and a full list row', async () => {
    const lists = Array.from({ length: 10 }, (_, index) => ({
      id: `w${index}`,
      name: `List ${index}`,
      isDefault: index === 0,
      itemCount: index === 1 ? 50 : 0,
    }));
    installApi(routes({ lists, membership: {} }));
    const user = userEvent.setup();
    renderWithProviders(<AddToWatchlistButton instrument={INSTRUMENT} />);

    await screen.findByRole('button', { name: 'Watchlist' });
    const { dialog } = await openPopover(user);

    expect(within(dialog).getByText('You can have up to 10 watchlists.')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: /New watchlist/ })).toBeDisabled();
    expect(within(dialog).getByRole('checkbox', { name: 'Add to List 1' })).toBeDisabled();
    expect(within(dialog).getByText(/Full \(50\)/)).toBeInTheDocument();
  });

  it('closes on Escape and returns focus to the trigger', async () => {
    installApi(routes());
    const user = userEvent.setup();
    renderWithProviders(<AddToWatchlistButton instrument={INSTRUMENT} />);

    const trigger = await screen.findByRole('button', { name: 'Watchlist' });
    trigger.focus();
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('dialog', { name: 'Add to watchlist' })).toBeInTheDocument();

    await user.keyboard('{Escape}');
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Add to watchlist' })).toBeNull(),
    );
    expect(trigger).toHaveFocus();
  });

  it('keeps only one popover open at a time', async () => {
    installApi(routes({ membership: {} }));
    const user = userEvent.setup();
    renderWithProviders(
      <div>
        <AddToWatchlistButton instrument={INSTRUMENT} />
        <AddToWatchlistButton
          instrument={{ ...INSTRUMENT, id: 'inst-2', symbol: 'TCS', name: 'TCS' }}
        />
      </div>,
    );

    const triggers = await screen.findAllByRole('button', { name: 'Watchlist' });
    await user.click(triggers[0]);
    expect(await screen.findAllByRole('dialog')).toHaveLength(1);

    await user.click(triggers[1]);
    await waitFor(() => expect(screen.getAllByRole('dialog')).toHaveLength(1));
    expect(triggers[0]).toHaveAttribute('aria-expanded', 'false');
    expect(triggers[1]).toHaveAttribute('aria-expanded', 'true');
  });
});
