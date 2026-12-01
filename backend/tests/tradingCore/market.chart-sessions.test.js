import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { pool, resetDatabase } from './helpers/db.js';
import { createInstrument } from './helpers/market.js';
import {
  resetMarketDataProvider,
  setMarketDataProvider,
} from '../../src/modules/trading-core/services/marketData/providers/index.js';
import {
  getChart,
  istDateKey,
  resetChartState,
  selectSessions,
} from '../../src/modules/trading-core/services/marketData/chart.service.js';

const SUNDAY = new Date('2026-11-22T12:00:00+05:30');

let stub;

function sessionPoints(day, { count = 8, start = 100 } = {}) {
  const open = new Date(`${day}T09:15:00+05:30`).getTime();
  return Array.from({ length: count }, (_, index) => ({
    t: new Date(open + index * 5 * 60 * 1000),
    o: start + index,
    h: start + index + 1,
    l: start + index - 1,
    c: start + index + 0.5,
    v: 1000 + index,
  }));
}

function createIntradayStub({ days = ['2026-11-19', '2026-11-20'], points = null } = {}) {
  return {
    name: 'stub',
    calls: { quotes: 0, chart: 0, profile: 0, validate: 0 },
    failChart: null,
    async getQuotes() {
      return [];
    },
    async getChart() {
      this.calls.chart += 1;
      if (this.failChart) throw this.failChart;
      return {
        previousClose: '999.0000',
        points: points ?? days.flatMap((day, index) => sessionPoints(day, { start: 100 + index })),
        asOf: SUNDAY,
        source: 'stub',
      };
    },
    async getProfile() {
      return null;
    },
    async validateSymbol(symbol) {
      return { valid: true, symbol, name: null, instrumentType: 'EQUITY' };
    },
  };
}

async function insertHistoryClose(instrumentId, date, close) {
  await pool.query(
    `INSERT INTO price_history
       (instrument_id, trade_date, open, high, low, close, volume, source)
     VALUES ($1, $2, $3, $3, $3, $4, 1000, 'stub')`,
    [instrumentId, date, close, close],
  );
}

beforeEach(async () => {
  await resetDatabase();
  resetChartState();
  stub = createIntradayStub();
  setMarketDataProvider(stub);
});

afterAll(async () => {
  resetMarketDataProvider();
  // pool is shared for the whole run; never closed by a single file
});

describe('session selection', () => {
  it('keeps only the latest trading date for a single session', () => {
    const points = [...sessionPoints('2026-11-19'), ...sessionPoints('2026-11-20')];
    const selected = selectSessions(points, 1);
    expect(selected.sessionDate).toBe('2026-11-20');
    expect(new Set(selected.points.map((point) => istDateKey(point.t)))).toEqual(
      new Set(['2026-11-20']),
    );
  });

  it('keeps the last five distinct dates for a week', () => {
    const days = [
      '2026-11-10',
      '2026-11-11',
      '2026-11-12',
      '2026-11-13',
      '2026-11-16',
      '2026-11-17',
    ];
    const selected = selectSessions(
      days.flatMap((day) => sessionPoints(day)),
      5,
    );
    expect(selected.sessionDate).toBe('2026-11-17');
    expect(new Set(selected.points.map((point) => istDateKey(point.t))).size).toBe(5);
  });
});

describe('intraday charts when the market is closed', () => {
  it("returns Friday's session for 1D on a Sunday", async () => {
    const instrument = await createInstrument();

    const chart = await getChart(instrument.id, '1D', { now: SUNDAY });

    expect(chart.interval).toBe('5m');
    expect(chart.points.length).toBeGreaterThan(0);
    expect(chart.sessionDate).toBe('2026-11-20');
    for (const point of chart.points) {
      expect(istDateKey(new Date(point.t))).toBe('2026-11-20');
    }
  });

  it('uses the previous trading day close from price_history for 1D', async () => {
    const instrument = await createInstrument();
    await insertHistoryClose(instrument.id, '2026-11-19', '111.0000');

    const chart = await getChart(instrument.id, '1D', { now: SUNDAY });

    expect(chart.previousClose).toBe('111.0000');
  });

  it('falls back to the provider previous close without history', async () => {
    const instrument = await createInstrument();
    const chart = await getChart(instrument.id, '1D', { now: SUNDAY });
    expect(chart.previousClose).toBe('999.0000');
  });

  it('returns the last five trading sessions for 1W', async () => {
    const days = [
      '2026-11-13',
      '2026-11-16',
      '2026-11-17',
      '2026-11-18',
      '2026-11-19',
      '2026-11-20',
    ];
    setMarketDataProvider(createIntradayStub({ days }));
    resetChartState();

    const instrument = await createInstrument();
    const chart = await getChart(instrument.id, '1W', { now: SUNDAY });

    const dates = [...new Set(chart.points.map((point) => istDateKey(new Date(point.t))))];
    expect(dates).toEqual(['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20']);
    expect(chart.sessionDate).toBe('2026-11-20');
    expect(chart.interval).toBe('30m');
  });

  it('serves the cached session on a second request', async () => {
    const instrument = await createInstrument();
    const first = await getChart(instrument.id, '1D', { now: SUNDAY });
    const second = await getChart(instrument.id, '1D', { now: SUNDAY });

    expect(stub.calls.chart).toBe(1);
    expect(second.sessionDate).toBe(first.sessionDate);
    expect(second.points.length).toBe(first.points.length);
  });
});

describe('empty provider results', () => {
  it('fails with 503 instead of returning an empty series, and caches nothing', async () => {
    setMarketDataProvider(createIntradayStub({ points: [] }));
    resetChartState();
    const instrument = await createInstrument();

    await expect(getChart(instrument.id, '1D', { now: SUNDAY })).rejects.toMatchObject({
      statusCode: 503,
      code: 'MARKET_DATA_UNAVAILABLE',
    });

    const cached = await pool.query('SELECT * FROM market_chart_cache WHERE instrument_id = $1', [
      instrument.id,
    ]);
    expect(cached.rowCount).toBe(0);
  });

  it('falls back to the expired cache when the provider returns nothing', async () => {
    const instrument = await createInstrument();
    await getChart(instrument.id, '1D', { now: SUNDAY });

    stub.getChart = async () => ({
      previousClose: null,
      points: [],
      asOf: SUNDAY,
      source: 'stub',
    });

    // Cache expiry is measured from the real fetch time, so move past it.
    const later = new Date(Date.now() + 2 * 60 * 60 * 1000);
    const chart = await getChart(instrument.id, '1D', { now: later });

    expect(chart.isStale).toBe(true);
    expect(chart.points.length).toBeGreaterThan(0);
  });
});
