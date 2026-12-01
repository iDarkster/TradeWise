import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { pool, resetDatabase } from './helpers/db.js';
import { createInstrument, createStubProvider } from './helpers/market.js';
import {
  resetMarketDataProvider,
  setMarketDataProvider,
} from '../../src/modules/trading-core/services/marketData/providers/index.js';
import {
  getChart,
  intervalForRange,
  resetChartState,
} from '../../src/modules/trading-core/services/marketData/chart.service.js';
import { getDailyHistory } from '../../src/modules/trading-core/services/marketData/history.service.js';

let stub;

beforeEach(async () => {
  await resetDatabase();
  resetChartState();
  stub = createStubProvider();
  setMarketDataProvider(stub);
});

afterAll(async () => {
  resetMarketDataProvider();
  // pool is shared for the whole run; never closed by a single file
});

describe('chart range mapping', () => {
  it('maps every supported range to its interval', () => {
    expect(intervalForRange('1D')).toBe('5m');
    expect(intervalForRange('1W')).toBe('30m');
    expect(intervalForRange('1M')).toBe('1d');
    expect(intervalForRange('3M')).toBe('1d');
    expect(intervalForRange('6M')).toBe('1d');
    expect(intervalForRange('1Y')).toBe('1d');
    expect(intervalForRange('3Y')).toBe('1wk');
    expect(intervalForRange('5Y')).toBe('1wk');
    expect(intervalForRange('ALL')).toBe('1mo');
  });
});

describe('chart.service', () => {
  it('caches a range and serves it until expiry', async () => {
    const instrument = await createInstrument();
    const now = new Date();

    const first = await getChart(instrument.id, '1Y', { now });
    expect(stub.calls.chart).toBe(1);
    expect(first.isStale).toBe(false);
    expect(typeof first.previousClose).toBe('string');

    const second = await getChart(instrument.id, '1Y', { now });
    expect(stub.calls.chart).toBe(1);
    expect(second.points.length).toBe(first.points.length);

    const later = new Date(now.getTime() + 3_601_000);
    await getChart(instrument.id, '1Y', { now: later });
    expect(stub.calls.chart).toBe(2);
  });

  it('serves expired cache as stale when the provider fails', async () => {
    const instrument = await createInstrument();
    const now = new Date();
    await getChart(instrument.id, '1Y', { now });

    stub.failChart = new Error('chart down');
    const later = new Date(now.getTime() + 3_601_000);
    const stale = await getChart(instrument.id, '1Y', { now: later });

    expect(stale.isStale).toBe(true);
    expect(stale.points.length).toBeGreaterThan(0);
  });

  it('returns 503 when the provider fails and nothing is cached', async () => {
    const instrument = await createInstrument();
    stub.failChart = new Error('chart down');

    await expect(getChart(instrument.id, '1D')).rejects.toMatchObject({
      statusCode: 503,
      code: 'MARKET_DATA_UNAVAILABLE',
    });
  });

  it('upserts daily candles idempotently into price_history', async () => {
    const instrument = await createInstrument();
    const now = new Date();

    await getChart(instrument.id, '1Y', { now });
    const firstCount = await pool.query(
      'SELECT count(*)::int AS total FROM price_history WHERE instrument_id = $1',
      [instrument.id],
    );

    await getChart(instrument.id, '1Y', { now: new Date(now.getTime() + 3_601_000) });
    const secondCount = await pool.query(
      'SELECT count(*)::int AS total FROM price_history WHERE instrument_id = $1',
      [instrument.id],
    );

    expect(firstCount.rows[0].total).toBe(40);
    expect(secondCount.rows[0].total).toBe(firstCount.rows[0].total);
  });
});

describe('history.service', () => {
  it('syncs a year on demand, then reads from price_history', async () => {
    const instrument = await createInstrument();
    const now = new Date();
    const from = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const to = now.toISOString().slice(0, 10);

    const history = await getDailyHistory(instrument.id, from, to);
    expect(stub.calls.chart).toBe(1);
    expect(history.points.length).toBeGreaterThan(0);
    expect(history.points[0]).toHaveProperty('t');

    const again = await getDailyHistory(instrument.id, from, to);
    expect(stub.calls.chart).toBe(1);
    expect(again.points.length).toBe(history.points.length);
  });
});
