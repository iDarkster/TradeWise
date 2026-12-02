import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { normalizeChart, normalizeQuote } from '../../src/modules/trading-core/services/marketData/normalize.js';

describe('normalizeQuote', () => {
  it('rounds to 4dp and derives change/changePercent with decimals', () => {
    const quote = normalizeQuote(
      {
        symbol: 'RELIANCE.NS',
        regularMarketPrice: 1377.500019,
        regularMarketPreviousClose: 1375.6,
        regularMarketOpen: 1369,
        regularMarketDayHigh: 1383,
        regularMarketDayLow: 1356.1,
        regularMarketVolume: 13167730.9,
        marketState: 'REGULAR',
        regularMarketTime: new Date('2026-11-20T09:58:10.000Z'),
      },
      { source: 'yahoo' },
    );

    expect(quote.price).toBe('1377.5000');
    expect(quote.previousClose).toBe('1375.6000');
    expect(quote.change).toBe('1.9000');
    expect(quote.changePercent).toBe('0.1381');
    expect(quote.volume).toBe(13167730);
    expect(quote.marketState).toBe('open');
    expect(quote.providerSymbol).toBe('RELIANCE.NS');
  });

  it('rejects missing, NaN, null and non-positive prices', () => {
    for (const price of [undefined, null, NaN, 0, -5]) {
      expect(
        normalizeQuote({ symbol: 'X', regularMarketPrice: price }, { source: 'test' }),
      ).toBeNull();
    }
  });

  it('guards previousClose = 0 by omitting change values', () => {
    const quote = normalizeQuote(
      { symbol: 'X', regularMarketPrice: 100, regularMarketPreviousClose: 0 },
      { source: 'test' },
    );
    expect(quote.price).toBe('100.0000');
    expect(quote.previousClose).toBeNull();
    expect(quote.change).toBeNull();
    expect(quote.changePercent).toBeNull();
  });

  it('maps provider market states to our enum', () => {
    const stateOf = (marketState) =>
      normalizeQuote({ symbol: 'X', regularMarketPrice: 10, marketState }, { source: 'test' })
        .marketState;
    expect(stateOf('PRE')).toBe('pre');
    expect(stateOf('POSTPOST')).toBe('post');
    expect(stateOf('CLOSED')).toBe('closed');
    expect(stateOf('SOMETHING_ELSE')).toBe('unknown');
  });
});

describe('normalizeChart', () => {
  it('drops points without a close and keeps the rest', () => {
    const chart = normalizeChart(
      {
        meta: { chartPreviousClose: 99.12345 },
        quotes: [
          {
            date: new Date('2026-11-01T00:00:00Z'),
            open: 100,
            high: 101,
            low: 99,
            close: 100.5,
            volume: 5,
          },
          { date: new Date('2026-11-02T00:00:00Z'), open: 101, high: 102, low: 100, close: null },
        ],
      },
      { source: 'test' },
    );

    expect(chart.points).toHaveLength(1);
    expect(chart.points[0].c).toBe(100.5);
    expect(chart.previousClose).toBe('99.1235');
  });
});

describe('mock provider', () => {
  it('is refused by the production configuration guard', () => {
    const result = spawnSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        `
          import MockProvider from './src/modules/trading-core/services/marketData/providers/mockProvider.js';
          try { new MockProvider(); console.log('ALLOWED'); }
          catch (error) { console.log('REFUSED:' + error.message); }
        `,
      ],
      {
        // backend/ (this file lives in backend/tests/tradingCore)
        cwd: new URL('../..', import.meta.url),
        env: {
          ...process.env,
          NODE_ENV: 'production',
          DATABASE_URL: 'postgresql://localhost/tradewise',
          CLIENT_ORIGIN: 'http://localhost:5173',
        },
        encoding: 'utf8',
      },
    );

    // The guard now runs while env.js loads, before the provider can be built.
    const output = `${result.stdout ?? ''}${result.stderr ?? ''}`;
    expect(result.status).not.toBe(0);
    expect(output).toContain('MARKET_DATA_PROVIDER=mock');
    expect(output).not.toContain('ALLOWED');
  });
});
