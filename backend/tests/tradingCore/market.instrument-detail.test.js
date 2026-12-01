import { authHeaders } from './helpers/auth.js';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from './helpers/app.js';
import { registerUser } from './helpers/auth.js';
import { pool, resetDatabase } from './helpers/db.js';
import { createInstrument, insertQuote } from './helpers/market.js';
import {
  resetMarketDataProvider,
  setMarketDataProvider,
} from '../../src/modules/trading-core/services/marketData/providers/index.js';
import { resetQuoteState } from '../../src/modules/trading-core/services/marketData/quote.service.js';
import {
  buildSummary,
  getChart,
  resetChartState,
} from '../../src/modules/trading-core/services/marketData/chart.service.js';

const app = buildApp();
const NOTICE = /unofficial third-party provider/;

let token;

function pointsOn(day, closes, { start = 100 } = {}) {
  const open = new Date(`${day}T09:15:00+05:30`).getTime();
  return closes.map((close, index) => ({
    t: new Date(open + index * 5 * 60 * 1000),
    o: start + index,
    h: close + 1,
    l: close - 1,
    c: close,
    v: 1000 + index,
  }));
}

function createStub({ chart = { previousClose: '99.0000', points: [], asOf: new Date() } } = {}) {
  return {
    name: 'stub',
    async getQuotes() {
      return [];
    },
    async getChart() {
      return { source: 'stub', ...chart };
    },
    async getProfile() {
      return null;
    },
    async validateSymbol(symbol) {
      return { valid: true, symbol, name: null, instrumentType: 'EQUITY' };
    },
  };
}

beforeEach(async () => {
  await resetDatabase();
  resetQuoteState();
  resetChartState();
  setMarketDataProvider(createStub());

  const user = await registerUser(app);
  token = user.accessToken;
});

afterAll(async () => {
  resetMarketDataProvider();
  // pool is shared for the whole run; never closed by a single file
});

const asUser = (req) => req.set(authHeaders(token));

async function insertHistory(instrumentId, rows) {
  for (const row of rows) {
    await pool.query(
      `INSERT INTO price_history
         (instrument_id, trade_date, open, high, low, close, volume, source)
       VALUES ($1, $2, $3, $3, $3, $4, 1000, 'stub')`,
      [instrumentId, row.date, row.close, row.close],
    );
  }
  // The helper above writes high = low = close; overwrite the range columns.
  for (const row of rows) {
    await pool.query(
      `UPDATE price_history SET high = $3, low = $4
        WHERE instrument_id = $1 AND trade_date = $2`,
      [instrumentId, row.date, row.high ?? row.close, row.low ?? row.close],
    );
  }
}

describe('GET /api/market/indices/:symbol', () => {
  it('requires authentication', async () => {
    const response = await request(app).get('/api/market/indices/NIFTY50');
    expect(response.status).toBe(401);
  });

  it('returns the active index with quote and stats in one request', async () => {
    const index = await createInstrument({
      symbol: 'NIFTY50',
      providerSymbol: '^NSEI',
      instrumentType: 'index',
      name: 'NIFTY 50',
    });
    await insertQuote(index.id, { price: '20000.0000', changePercent: '1.0000' });
    await insertHistory(index.id, [
      { date: '2026-11-10', close: '19500.0000', high: '19800.1250', low: '19000.5000' },
      { date: '2026-11-20', close: '20000.0000', high: '20100.7500', low: '19400.0000' },
    ]);

    const response = await asUser(request(app).get('/api/market/indices/nifty50'));

    expect(response.status).toBe(200);
    expect(response.body.meta.dataNotice).toMatch(NOTICE);
    expect(response.body.data).toMatchObject({
      symbol: 'NIFTY50',
      name: 'NIFTY 50',
      instrumentType: 'index',
      currency: 'INR',
    });
    expect(response.body.data.quote.price).toBe('20000.0000');
    expect(response.body.data.stats).toEqual({
      fiftyTwoWeekHigh: '20100.7500',
      fiftyTwoWeekLow: '19000.5000',
      fiftyTwoWeekFrom: '2026-11-10',
      fiftyTwoWeekTo: '2026-11-20',
    });
  });

  it('404s for an equity symbol, an inactive index and an unknown symbol', async () => {
    const equity = await createInstrument({ symbol: 'RELIANCE' });
    await insertQuote(equity.id);

    const inactive = await createInstrument({
      symbol: 'OLDINDEX',
      providerSymbol: '^OLD',
      instrumentType: 'index',
      isActive: false,
    });
    await insertQuote(inactive.id);

    await asUser(request(app).get('/api/market/indices/RELIANCE')).expect(404);
    const inactiveResponse = await asUser(request(app).get('/api/market/indices/OLDINDEX'));
    expect(inactiveResponse.status).toBe(404);
    expect(inactiveResponse.body.error.code).toBe('INSTRUMENT_NOT_FOUND');

    const unknown = await asUser(request(app).get('/api/market/indices/NOPE'));
    expect(unknown.status).toBe(404);
    expect(unknown.body.error.code).toBe('INSTRUMENT_NOT_FOUND');
  });
});

describe('52-week stats', () => {
  it('returns null fields (and never invents values) when no history can be synced', async () => {
    const instrument = await createInstrument({ symbol: 'NOHIST' });
    await insertQuote(instrument.id);

    const response = await asUser(request(app).get('/api/market/instruments/by-symbol/NSE/NOHIST'));

    expect(response.status).toBe(200);
    expect(response.body.data.stats).toEqual({
      fiftyTwoWeekHigh: null,
      fiftyTwoWeekLow: null,
      fiftyTwoWeekFrom: null,
      fiftyTwoWeekTo: null,
    });
  });

  it('syncs one year of history first, then computes stats from price_history', async () => {
    const instrument = await createInstrument({ symbol: 'SYNCCO' });
    await insertQuote(instrument.id);
    setMarketDataProvider(
      createStub({
        chart: {
          previousClose: '99.0000',
          points: [
            { t: new Date('2026-11-18T00:00:00Z'), o: 100, h: 101, l: 99, c: 100, v: 1 },
            { t: new Date('2026-11-19T00:00:00Z'), o: 110, h: 119, l: 109, c: 118, v: 1 },
            { t: new Date('2026-11-20T00:00:00Z'), o: 95, h: 96, l: 88, c: 89, v: 1 },
          ],
          asOf: new Date('2026-11-20T09:30:00+05:30'),
        },
      }),
    );

    const response = await asUser(request(app).get('/api/market/instruments/by-symbol/NSE/SYNCCO'));

    expect(response.status).toBe(200);
    expect(response.body.data.stats).toMatchObject({
      fiftyTwoWeekHigh: '119.0000',
      fiftyTwoWeekLow: '88.0000',
    });
    expect(response.body.data.stats.fiftyTwoWeekTo).toBeTruthy();
  });

  it('ignores rows older than 365 days and is included on the id endpoint', async () => {
    const instrument = await createInstrument({ symbol: 'WINDOW' });
    await insertQuote(instrument.id);
    await insertHistory(instrument.id, [
      { date: '2024-01-10', close: '500.0000' },
      { date: '2026-11-18', close: '150.0000', high: '160.0000', low: '140.0000' },
    ]);

    const response = await asUser(request(app).get(`/api/market/instruments/${instrument.id}`));

    expect(response.status).toBe(200);
    expect(response.body.data.stats).toEqual({
      fiftyTwoWeekHigh: '160.0000',
      fiftyTwoWeekLow: '140.0000',
      fiftyTwoWeekFrom: '2026-11-18',
      fiftyTwoWeekTo: '2026-11-18',
    });
  });
});

describe('chart summary', () => {
  const SUNDAY = new Date('2026-11-22T12:00:00+05:30');

  it('computes 1D from the previous close with decimal.js', async () => {
    setMarketDataProvider(
      createStub({
        chart: {
          previousClose: '99.0000',
          points: pointsOn('2026-11-20', [100, 102, 101], { start: 100 }),
          asOf: SUNDAY,
        },
      }),
    );
    const instrument = await createInstrument();

    const chart = await getChart(instrument.id, '1D', { now: SUNDAY });

    expect(chart.summary).toEqual({
      startPrice: '99.0000',
      endPrice: '101.0000',
      change: '2.0000',
      changePercent: '2.0202',
    });
  });

  it('computes daily ranges from the first and last close', async () => {
    setMarketDataProvider(
      createStub({
        chart: {
          previousClose: '10.0000',
          points: [
            { t: new Date('2026-08-25T00:00:00Z'), o: 200, h: 205, l: 198, c: 200, v: 1 },
            { t: new Date('2026-09-25T00:00:00Z'), o: 210, h: 210, l: 207, c: 210, v: 1 },
            { t: new Date('2026-10-25T00:00:00Z'), o: 220, h: 222, l: 216, c: 220, v: 1 },
          ],
          asOf: SUNDAY,
        },
      }),
    );
    const instrument = await createInstrument();

    const chart = await getChart(instrument.id, '3M', { now: SUNDAY });

    expect(chart.summary).toEqual({
      startPrice: '200.0000',
      endPrice: '220.0000',
      change: '20.0000',
      changePercent: '10.0000',
    });
  });

  it('guards against a zero start price', () => {
    expect(buildSummary([{ c: 0 }, { c: 5 }], '1M', null)).toEqual({
      startPrice: '0.0000',
      endPrice: '5.0000',
      change: '5.0000',
      changePercent: null,
    });
  });

  it('is exposed by the HTTP chart endpoint', async () => {
    const instrument = await createInstrument({ symbol: 'SUMMARY' });
    setMarketDataProvider(
      createStub({
        chart: {
          previousClose: '99.0000',
          points: [
            { t: new Date('2026-11-20T09:15:00+05:30'), o: 100, h: 101, l: 99, c: 100, v: 1 },
            { t: new Date('2026-11-20T09:20:00+05:30'), o: 100, h: 104, l: 99, c: 104, v: 1 },
          ],
          asOf: new Date('2026-11-20T09:20:00+05:30'),
        },
      }),
    );

    const response = await asUser(
      request(app).get(`/api/market/instruments/${instrument.id}/chart`).query({ range: '1D' }),
    );

    expect(response.status).toBe(200);
    expect(response.body.data.summary).toEqual({
      startPrice: '99.0000',
      endPrice: '104.0000',
      change: '5.0000',
      changePercent: '5.0505',
    });
    expect(typeof response.body.data.summary.change).toBe('string');
  });
});
