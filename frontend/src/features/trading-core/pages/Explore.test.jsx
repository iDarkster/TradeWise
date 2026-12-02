import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { envelope, errorEnvelope, renderWithProviders } from '../test/utils.jsx';
import Explore from './Explore.jsx';

function mover(name, symbol, overrides = {}) {
  return {
    instrumentId: `${symbol}-id`,
    symbol,
    exchange: 'NSE',
    name,
    instrumentType: 'equity',
    price: '100.0000',
    change: '2.0000',
    changePercent: '2.0408',
    volume: 1000,
    asOf: '2026-11-20T09:58:11.000Z',
    marketState: 'closed',
    sparkline: [98, 99, 100],
    ...overrides,
  };
}

const MOST_ACTIVE = [
  mover('Active One', 'ACT1'),
  mover('Active Two', 'ACT2'),
  mover('Active Three', 'ACT3'),
  mover('Active Four', 'ACT4'),
];

const GAINERS = [mover('Gainer Co', 'GAIN')];
const LOSERS = [mover('Loser Co', 'LOSE', { change: '-3.0000', changePercent: '-2.91' })];

const SECTORS = [
  {
    sector: 'Financial Services',
    instrumentCount: 2,
    advancing: 2,
    declining: 0,
    unchanged: 0,
    avgChangePercent: '2.5138',
  },
];

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function installFetch({ volume, losers, sectors, failVolume = false } = {}) {
  const calls = [];
  const mock = vi.fn((url) => {
    const target = String(url);
    calls.push(target);

    if (target.includes('/api/trading-core/modules')) {
      return Promise.resolve(
        envelope({
          modules: ['market', 'wallet', 'charges', 'portfolio', 'trading', 'watchlist'],
          schedulerEnabled: true,
        }),
      );
    }
    if (target.includes('/api/portfolio/summary')) {
      return Promise.resolve(envelope({ holdingsCount: 0 }));
    }
    if (target.includes('/api/wallet')) {
      return Promise.resolve(envelope({ availableBalance: '1000000.0000' }));
    }
    if (target.includes('/api/orders')) {
      return Promise.resolve(envelope([], { total: 0 }));
    }
    if (target.includes('/market/status')) {
      return Promise.resolve(envelope({ state: 'closed' }));
    }
    if (target.includes('/market/movers')) {
      const type = new URL(target, 'http://x').searchParams.get('type');
      if (type === 'volume') {
        if (failVolume) return Promise.resolve(errorEnvelope('Movers down'));
        if (volume) return volume.promise.then((data) => envelope(data));
        return Promise.resolve(envelope(MOST_ACTIVE));
      }
      if (type === 'losers') {
        if (losers) return losers.promise.then((data) => envelope(data));
        return Promise.resolve(envelope(LOSERS));
      }
      return Promise.resolve(envelope(GAINERS));
    }
    if (target.includes('/market/sectors')) {
      if (sectors) return sectors.promise.then((data) => envelope(data));
      return Promise.resolve(envelope(SECTORS));
    }
    return Promise.resolve(envelope([]));
  });
  vi.stubGlobal('fetch', mock);
  return { mock, calls };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Explore', () => {
  it('shows per-section skeletons, then real data in all three sections', async () => {
    const volume = deferred();
    const sectorData = deferred();
    installFetch({ volume, sectors: sectorData });

    renderWithProviders(<Explore />);

    expect(screen.getByText('Loading movers…')).toBeInTheDocument();
    expect(screen.getByText('Loading sectors…')).toBeInTheDocument();

    volume.resolve(MOST_ACTIVE);
    sectorData.resolve(SECTORS);

    expect(await screen.findByText('Active One')).toBeInTheDocument();
    expect((await screen.findAllByText('Gainer Co')).length).toBeGreaterThan(0);
    expect(await screen.findByText('Financial Services')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Your investments' })).toBeInTheDocument();
  });

  it('keeps sections independent when one request fails', async () => {
    installFetch({ failVolume: true });

    renderWithProviders(<Explore />);

    expect(
      await screen.findByText(
        'Most active stocks are unavailable right now.',
        {},
        { timeout: 3000 },
      ),
    ).toBeInTheDocument();
    expect((await screen.findAllByText('Gainer Co')).length).toBeGreaterThan(0);
    expect(await screen.findByText('Financial Services')).toBeInTheDocument();
  });

  it('switches movers pills without showing stale rows', async () => {
    const losers = deferred();
    const { calls } = installFetch({ losers });

    renderWithProviders(<Explore />);
    expect((await screen.findAllByText('Gainer Co')).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: 'Losers' }));

    expect(screen.queryAllByText('Gainer Co')).toHaveLength(0);
    expect(screen.getByText('Loading movers…')).toBeInTheDocument();
    expect(calls.some((url) => url.includes('type=losers'))).toBe(true);

    losers.resolve(LOSERS);
    expect((await screen.findAllByText('Loser Co')).length).toBeGreaterThan(0);
    expect(screen.queryAllByText('Gainer Co')).toHaveLength(0);
  });

  it('encodes sector names into the screener link', async () => {
    installFetch();

    renderWithProviders(<Explore />);

    const link = await screen.findByRole('link', { name: /Financial Services/ });
    expect(link).toHaveAttribute('href', '/stocks?sector=Financial%20Services');
  });

  it('renders empty states per section', async () => {
    installFetch({ volume: { promise: Promise.resolve([]) } });

    renderWithProviders(<Explore />);

    expect(await screen.findByText('No active stocks to show right now.')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText('Financial Services')).toBeInTheDocument());
  });
});
