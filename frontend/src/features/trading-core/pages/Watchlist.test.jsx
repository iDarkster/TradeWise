import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { fail, installApi, installMatchMedia, ok } from '../test/apiMock.js';
import { renderWithProviders } from '../test/utils.jsx';
import Watchlist from './Watchlist.jsx';

const RELIANCE = {
  itemId: 'i-rel',
  addedAt: '2026-11-23T05:00:00.000Z',
  instrument: {
    id: 'inst-rel',
    symbol: 'RELIANCE',
    exchange: 'NSE',
    name: 'Reliance Industries',
    instrumentType: 'equity',
    sector: 'Energy',
    isActive: true,
    isTradable: true,
  },
  quote: {
    price: '2500.0000',
    previousClose: '2490.0000',
    change: '10.0000',
    changePercent: '0.4016',
    volume: 1000,
    asOf: '2026-11-23T05:00:00.000Z',
    marketState: 'closed',
    isStale: false,
  },
  sparkline: [2400, 2420, 2450, 2480, 2500],
};

const NIFTY = {
  itemId: 'i-nifty',
  addedAt: '2026-11-22T05:00:00.000Z',
  instrument: {
    id: 'inst-nifty',
    symbol: 'NIFTY50',
    exchange: 'NSE',
    name: 'NIFTY 50',
    instrumentType: 'index',
    sector: null,
    isActive: true,
    isTradable: false,
  },
  quote: null,
  sparkline: [],
};

const TCS = {
  itemId: 'i-tcs',
  addedAt: '2026-11-21T05:00:00.000Z',
  instrument: {
    id: 'inst-tcs',
    symbol: 'TCS',
    exchange: 'NSE',
    name: 'Tata Consultancy',
    instrumentType: 'equity',
    sector: 'Technology',
    isActive: true,
    isTradable: true,
  },
  quote: {
    price: '3800.0000',
    previousClose: '3820.0000',
    change: '-20.0000',
    changePercent: '-0.5236',
    volume: 500,
    asOf: '2026-11-23T05:00:00.000Z',
    marketState: 'closed',
    isStale: false,
  },
  sparkline: [3900, 3880, 3850, 3820, 3800],
};

const LISTS = [
  { id: 'w1', name: 'My Watchlist', isDefault: true, itemCount: 2 },
  { id: 'w2', name: 'Ideas', isDefault: false, itemCount: 1 },
];

const META = {
  asOf: '2026-11-23T05:00:00.000Z',
  isStale: false,
  count: 2,
  dataNotice: 'Educational use only.',
};

const CONFIG = {
  mode: 'PRACTICE',
  priceBandPercent: '20',
  maxOrderValue: '10000000.0000',
  pendingOrderExpiryDays: 7,
  maxPendingOrdersPerUser: 50,
};

const WALLET = {
  availableBalance: '1000000.0000',
  reservedBalance: '0.0000',
  totalBalance: '1000000.0000',
};

const SEARCH_RESULTS = [
  {
    instrumentId: 'inst-rel',
    symbol: 'RELIANCE',
    exchange: 'NSE',
    name: 'Reliance Industries',
    instrumentType: 'equity',
    isTradable: true,
  },
  {
    instrumentId: 'inst-tcs',
    symbol: 'TCS',
    exchange: 'NSE',
    name: 'Tata Consultancy',
    instrumentType: 'equity',
    isTradable: true,
  },
];

function routes({
  lists = LISTS,
  items = [RELIANCE, NIFTY],
  meta = META,
  itemsError = false,
  add = true,
} = {}) {
  return [
    {
      match: '/api/watchlists/w1/items',
      method: 'POST',
      respond: add
        ? ok({ item: { itemId: 'i-new', instrument: TCS.instrument }, alreadyPresent: false })
        : fail('Full', 'WATCHLIST_FULL', 409),
    },
    {
      match: '/api/watchlists/w1/items/inst-rel',
      method: 'DELETE',
      respond: ok({ removed: true }),
    },
    {
      match: '/api/watchlists/w1/items',
      method: 'GET',
      respond: itemsError
        ? fail('Server error', 'INTERNAL_ERROR', 500)
        : ok({ watchlist: { id: 'w1', name: 'My Watchlist', isDefault: true }, items }, meta),
    },
    {
      match: '/api/watchlists/w2/items',
      method: 'GET',
      respond: ok(
        { watchlist: { id: 'w2', name: 'Ideas', isDefault: false }, items: [TCS] },
        { ...META, count: 1 },
      ),
    },
    { match: '/api/watchlists/w1', method: 'PATCH', respond: ok({ ...LISTS[0], name: 'Core' }) },
    { match: '/api/watchlists/w2', method: 'DELETE', respond: ok({ deleted: true }) },
    {
      match: '/api/watchlists',
      method: 'POST',
      respond: ok({ id: 'w9', name: 'Breakouts', isDefault: false, itemCount: 0 }),
    },
    {
      match: '/api/watchlists',
      method: 'GET',
      respond: ok(lists, { maxWatchlists: 10, maxItemsPerWatchlist: 50 }),
    },
    { match: '/api/market/search', respond: ok(SEARCH_RESULTS, { count: 2 }) },
    { match: '/api/market/status', respond: ok({ state: 'closed' }) },
    { match: '/api/trading/config', respond: ok(CONFIG) },
    { match: '/api/wallet', respond: ok(WALLET) },
    { match: '/api/portfolio/holdings/by-instrument/', respond: ok({ holding: null }) },
    { match: '/api/orders?', respond: ok([], { page: 1, pageSize: 20, total: 0 }) },
  ];
}

function renderPage(route = '/watchlist', options = {}) {
  installMatchMedia(options.matchMedia);
  const api = installApi(routes(options));
  renderWithProviders(<Watchlist />, { route });
  return api;
}

describe('Watchlist page', () => {
  it('renders lists, quotes, an index tag and the empty right pane', async () => {
    renderPage();

    expect(await screen.findByText('My Watchlist')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /My Watchlist/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getAllByText('Reliance Industries').length).toBeGreaterThan(0);
    expect(screen.getAllByText('2,500.00').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Index').length).toBeGreaterThan(0);
    expect(screen.getAllByText('NIFTY 50').length).toBeGreaterThan(0);
    expect(screen.getAllByRole('img', { name: /RELIANCE 30-day trend/ }).length).toBeGreaterThan(0);
    expect(screen.getByText('Select a stock to get started')).toBeInTheDocument();
    expect(screen.getByText(/Virtual balance:/)).toBeInTheDocument();
  });

  it('honours a ?list deep link and switches lists with arrow keys', async () => {
    renderPage('/watchlist?list=w2');
    expect((await screen.findAllByText('Tata Consultancy')).length).toBeGreaterThan(0);
    expect(screen.getByRole('tab', { name: /Ideas/ })).toHaveAttribute('aria-selected', 'true');

    const user = userEvent.setup();
    screen.getByRole('tab', { name: /Ideas/ }).focus();
    await user.keyboard('{ArrowLeft}');
    expect((await screen.findAllByText('Reliance Industries')).length).toBeGreaterThan(0);
    expect(screen.getByRole('tab', { name: /My Watchlist/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  it('sorts by price with three states and keeps null prices last', async () => {
    renderPage();
    const user = userEvent.setup();

    await screen.findByText('My Watchlist');
    const header = screen.getByRole('columnheader', { name: /Market price/ });
    expect(header).toHaveAttribute('aria-sort', 'none');
    const button = within(header).getByRole('button', { name: /Market price/ });

    await user.click(button);
    expect(header).toHaveAttribute('aria-sort', 'ascending');
    let rows = screen.getAllByRole('row').filter((row) => row.querySelector('td'));
    expect(rows[0].textContent).toContain('RELIANCE');
    expect(rows[rows.length - 1].textContent).toContain('NIFTY50');

    await user.click(button);
    expect(header).toHaveAttribute('aria-sort', 'descending');
    rows = screen.getAllByRole('row').filter((row) => row.querySelector('td'));
    expect(rows[rows.length - 1].textContent).toContain('NIFTY50');

    await user.click(button);
    expect(header).toHaveAttribute('aria-sort', 'none');
  });

  it('removes an item and offers one-click Undo', async () => {
    const api = renderPage();
    const user = userEvent.setup();

    await screen.findByText('My Watchlist');
    await user.click(
      screen.getAllByRole('button', { name: 'Remove Reliance Industries from My Watchlist' })[0],
    );

    expect(await screen.findByText('Removed RELIANCE from My Watchlist')).toBeInTheDocument();
    expect(api.callsTo('/api/watchlists/w1/items/inst-rel', 'DELETE')).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(api.callsTo('/api/watchlists/w1/items', 'POST')).toHaveLength(1));
    expect(api.callsTo('/api/watchlists/w1/items', 'POST')[0].body).toEqual({
      instrumentId: 'inst-rel',
    });
  });

  it('adds an instrument through search and flags one already present', async () => {
    const api = renderPage();
    const user = userEvent.setup();

    await screen.findByText('My Watchlist');
    await user.click(screen.getByRole('button', { name: 'Add stocks' }));

    const input = screen.getByRole('combobox');
    await user.type(input, 'REL');
    const tcsOption = await screen.findByRole('option', { name: /Tata Consultancy/ });
    expect(screen.getAllByText('In list').length).toBeGreaterThan(0);

    await user.click(tcsOption);
    expect(await screen.findByText('Added TCS to My Watchlist')).toBeInTheDocument();
    expect(api.callsTo('/api/watchlists/w1/items', 'POST')).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: 'Add stocks' }));
    await user.type(screen.getByRole('combobox'), 'REL');
    await user.click(await screen.findByRole('option', { name: /Reliance Industries/ }));
    expect((await screen.findAllByText('Already in this watchlist')).length).toBeGreaterThan(0);
    expect(api.callsTo('/api/watchlists/w1/items', 'POST')).toHaveLength(1);
  });

  it('creates and renames lists, and protects the default from deletion', async () => {
    const api = renderPage();
    const user = userEvent.setup();

    await screen.findByText('My Watchlist');
    await user.click(screen.getByRole('button', { name: '+ New' }));
    const createDialog = await screen.findByRole('dialog', { name: 'New watchlist' });
    await user.type(within(createDialog).getByLabelText('Watchlist name'), 'Breakouts');
    await user.click(within(createDialog).getByRole('button', { name: 'Create' }));

    expect(await screen.findByText('Created Breakouts')).toBeInTheDocument();
    expect(api.callsTo('/api/watchlists', 'POST')[0].body).toEqual({ name: 'Breakouts' });

    await user.click(screen.getByRole('button', { name: 'Watchlist actions' }));
    await user.click(screen.getByRole('button', { name: 'Rename' }));
    const renameDialog = await screen.findByRole('dialog', { name: 'Rename watchlist' });
    const field = within(renameDialog).getByLabelText('Watchlist name');
    await user.clear(field);
    await user.type(field, 'Core');
    await user.click(within(renameDialog).getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('Watchlist renamed')).toBeInTheDocument();
    expect(api.callsTo('/api/watchlists/w1', 'PATCH')[0].body).toEqual({ name: 'Core' });

    await user.click(screen.getByRole('button', { name: 'Watchlist actions' }));
    expect(screen.getByRole('button', { name: 'Delete' })).toBeDisabled();
    expect(screen.getByText(/default watchlist can't be deleted/i)).toBeInTheDocument();
  });

  it('deletes a non-default list after confirmation', async () => {
    const api = renderPage('/watchlist?list=w2');
    const user = userEvent.setup();

    expect((await screen.findAllByText('Tata Consultancy')).length).toBeGreaterThan(0);
    await user.click(screen.getByRole('button', { name: 'Watchlist actions' }));
    await user.click(screen.getByRole('button', { name: 'Delete' }));

    const dialog = await screen.findByRole('dialog', { name: 'Delete Ideas?' });
    expect(
      within(dialog).getByText(/The stocks in it won't be affected elsewhere\./),
    ).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }));

    expect(await screen.findByText('Deleted Ideas')).toBeInTheDocument();
    expect(api.callsTo('/api/watchlists/w2', 'DELETE')).toHaveLength(1);
  });

  it('loads an equity into the trade panel and an index into the info card', async () => {
    renderPage('/watchlist', { matchMedia: { '(min-width: 1024px)': true } });
    const user = userEvent.setup();

    await screen.findByText('My Watchlist');
    const equityRow = screen
      .getAllByRole('row')
      .find((row) => row.textContent.includes('Reliance Industries'));
    await user.click(equityRow);

    expect(
      (await screen.findAllByRole('button', { name: 'Review buy order' })).length,
    ).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: 'View stock' })).toHaveAttribute(
      'href',
      '/stocks/NSE/RELIANCE',
    );

    const indexRow = screen.getAllByRole('row').find((row) => row.textContent.includes('NIFTY50'));
    await user.click(indexRow);
    expect((await screen.findAllByText("Indices can't be traded")).length).toBeGreaterThan(0);
  });

  it('opens the trade sheet for a mobile row tap', async () => {
    renderPage();
    const user = userEvent.setup();

    await screen.findByText('My Watchlist');
    const selectable = screen
      .getAllByRole('button', { name: /RELIANCE/ })
      .find((button) => button.textContent.includes('Reliance Industries'));
    await user.click(selectable);

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Trade')).toBeInTheDocument();
    expect(
      within(dialog).getAllByRole('button', { name: 'Review buy order' }).length,
    ).toBeGreaterThan(0);
  });

  it('shows the empty state with both actions', async () => {
    renderPage('/watchlist', { items: [] });

    expect(await screen.findByText('This watchlist is empty')).toBeInTheDocument();
    expect(screen.getByText(/Search above to add stocks/)).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Add stocks' }).length).toBeGreaterThan(1);
    expect(screen.getByRole('link', { name: 'Explore stocks' })).toHaveAttribute(
      'href',
      '/explore',
    );
  });

  it('shows stale and unavailable price banners', async () => {
    renderPage('/watchlist', {
      meta: { ...META, isStale: true, quotesUnavailable: true },
    });

    expect(await screen.findByText('Prices are temporarily unavailable')).toBeInTheDocument();
    expect(screen.getAllByText('Delayed data').length).toBeGreaterThan(0);
  });

  it('keeps the list pills usable when the items request fails', async () => {
    renderPage('/watchlist', { itemsError: true });

    expect(await screen.findByText('My Watchlist')).toBeInTheDocument();
    expect(
      await screen.findByText('This watchlist could not be loaded.', {}, { timeout: 4000 }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });
});
