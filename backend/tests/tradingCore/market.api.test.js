import { authHeaders } from './helpers/auth.js';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from './helpers/app.js';
import { createAdmin, registerUser } from './helpers/auth.js';
import { pool, resetDatabase } from './helpers/db.js';
import { createStubProvider } from './helpers/market.js';
import {
  resetMarketDataProvider,
  setMarketDataProvider,
} from '../../src/modules/trading-core/services/marketData/providers/index.js';
import { resetQuoteState } from '../../src/modules/trading-core/services/marketData/quote.service.js';
import { resetChartState } from '../../src/modules/trading-core/services/marketData/chart.service.js';

const app = buildApp();
const NOTICE = /unofficial third-party provider/;

let stub;
let userToken;
let adminToken;

beforeEach(async () => {
  await resetDatabase();
  resetQuoteState();
  resetChartState();
  stub = createStubProvider();
  setMarketDataProvider(stub);

  const user = await registerUser(app);
  userToken = user.accessToken;
  const admin = await createAdmin(app);
  adminToken = admin.accessToken;
});

afterAll(async () => {
  resetMarketDataProvider();
  // pool is shared for the whole run; never closed by a single file
});

const asUser = (req) => req.set(authHeaders(userToken));
const asAdmin = (req) => req.set(authHeaders(adminToken));

async function createInstrument(body = {}) {
  return asAdmin(request(app).post('/api/admin/market/instruments')).send({
    exchange: 'NSE',
    symbol: 'NEWCO',
    instrumentType: 'equity',
    ...body,
  });
}

describe('market authentication', () => {
  it('requires authentication on market routes', async () => {
    for (const path of [
      '/api/market/status',
      '/api/market/indices',
      '/api/market/search?q=reliance',
      '/api/market/movers',
      '/api/market/quotes?ids=00000000-0000-4000-8000-000000000000',
      '/api/market/instruments/00000000-0000-4000-8000-000000000000',
    ]) {
      const response = await request(app).get(path);
      expect(response.status).toBe(401);
    }
  });

  it('blocks normal users from admin market routes', async () => {
    const response = await asUser(request(app).get('/api/admin/market/status'));
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('FORBIDDEN');
  });

  it('includes the data notice on every market response', async () => {
    const response = await asUser(request(app).get('/api/market/status'));
    expect(response.status).toBe(200);
    expect(response.body.meta.dataNotice).toMatch(NOTICE);
  });
});

describe('admin market instruments', () => {
  it('validates, creates and enriches an instrument', async () => {
    const response = await createInstrument();

    expect(response.status).toBe(201);
    expect(response.body.data.instrument).toMatchObject({
      symbol: 'NEWCO',
      providerSymbol: 'NEWCO.NS',
      exchange: 'NSE',
      instrumentType: 'equity',
      isTradable: true,
    });
    expect(response.body.data.sync).toEqual({ profile: true, quote: true, history: true });
    expect(response.body.meta.dataNotice).toMatch(NOTICE);
  });

  it('rejects duplicates and provider-invalid symbols', async () => {
    await createInstrument();

    const duplicate = await createInstrument();
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe('INSTRUMENT_ALREADY_EXISTS');

    const invalid = await createInstrument({
      symbol: 'BADCO',
      providerSymbol: 'INVALID.NS',
      instrumentType: 'equity',
    });
    expect(invalid.status).toBe(422);
    expect(invalid.body.error.code).toBe('SYMBOL_NOT_FOUND_AT_PROVIDER');
  });

  it('cannot make an index tradable', async () => {
    const created = await createInstrument({
      symbol: 'NIFTY50',
      providerSymbol: '^NSEI',
      instrumentType: 'index',
    });
    expect(created.status).toBe(201);
    expect(created.body.data.instrument.isTradable).toBe(false);

    const patch = await asAdmin(
      request(app).patch(`/api/admin/market/instruments/${created.body.data.instrument.id}`),
    ).send({ isTradable: true });

    expect(patch.status).toBe(409);
    expect(patch.body.error.code).toBe('INDEX_CANNOT_BE_TRADABLE');
  });

  it('lists active and inactive instruments for admins', async () => {
    const created = await createInstrument();
    const id = created.body.data.instrument.id;

    await asAdmin(request(app).patch(`/api/admin/market/instruments/${id}`)).send({
      isActive: false,
    });

    const list = await asAdmin(
      request(app).get('/api/admin/market/instruments').query({ isActive: false }),
    );
    expect(list.status).toBe(200);
    expect(list.body.data).toHaveLength(1);
    expect(list.body.data[0].isActive).toBe(false);
    expect(list.body.meta).toMatchObject({ page: 1, pageSize: 20, total: 1 });
  });

  it('runs an admin refresh and records it in market_sync_log', async () => {
    const created = await createInstrument();

    const refresh = await asAdmin(request(app).post('/api/admin/market/refresh')).send({
      scope: 'quotes',
      instrumentId: created.body.data.instrument.id,
    });

    expect(refresh.status).toBe(200);
    expect(refresh.body.data).toMatchObject({
      status: 'success',
      details: { scope: 'quotes', ok: 1, failed: 0 },
    });

    const logs = await pool.query(
      `SELECT job, status, details FROM market_sync_log ORDER BY started_at DESC LIMIT 1`,
    );
    expect(logs.rows[0].job).toBe('admin_refresh');
    expect(logs.rows[0].status).toBe('success');

    const status = await asAdmin(request(app).get('/api/admin/market/status'));
    expect(status.status).toBe(200);
    expect(status.body.data.provider).toBe('stub');
    expect(status.body.data.lastRuns.length).toBeGreaterThan(0);
  });
});

describe('public market endpoints', () => {
  async function setupInstrument() {
    const created = await createInstrument();
    return created.body.data.instrument;
  }

  it('serves status, indices and search', async () => {
    await setupInstrument();
    await createInstrument({
      symbol: 'NIFTY50',
      providerSymbol: '^NSEI',
      instrumentType: 'index',
    });

    const status = await asUser(request(app).get('/api/market/status'));
    expect(status.status).toBe(200);
    expect(status.body.data).toMatchObject({ exchange: 'NSE', timezone: 'Asia/Kolkata' });

    const indices = await asUser(request(app).get('/api/market/indices'));
    expect(indices.status).toBe(200);
    expect(indices.body.data.map((row) => row.symbol)).toEqual(['NIFTY50']);
    expect(typeof indices.body.data[0].price).toBe('string');

    const search = await asUser(request(app).get('/api/market/search').query({ q: 'newco' }));
    expect(search.status).toBe(200);
    expect(search.body.data[0].symbol).toBe('NEWCO');

    const typeFiltered = await asUser(
      request(app).get('/api/market/search').query({ q: 'nifty', type: 'index' }),
    );
    expect(typeFiltered.body.data).toHaveLength(1);
  });

  it('serves quotes, movers, details, quote, chart and history', async () => {
    const instrument = await setupInstrument();

    const quotes = await asUser(
      request(app).get('/api/market/quotes').query({ ids: instrument.id, sparkline: 'true' }),
    );
    expect(quotes.status).toBe(200);
    expect(quotes.body.data).toHaveLength(1);
    expect(typeof quotes.body.data[0].price).toBe('string');
    expect(Number.isNaN(Number(quotes.body.data[0].price))).toBe(false);
    expect(quotes.body.meta.sparklines).toBeTruthy();

    const movers = await asUser(request(app).get('/api/market/movers').query({ type: 'gainers' }));
    expect(movers.status).toBe(200);
    expect(movers.body.data[0].symbol).toBe('NEWCO');
    expect(movers.body.meta).toHaveProperty('marketState');

    const details = await asUser(request(app).get(`/api/market/instruments/${instrument.id}`));
    expect(details.status).toBe(200);
    expect(details.body.data).toMatchObject({
      symbol: 'NEWCO',
      name: 'Stub Company',
      sector: 'Technology',
    });
    expect(details.body.data.quote).toBeTruthy();

    const bySymbol = await asUser(request(app).get('/api/market/instruments/by-symbol/NSE/NEWCO'));
    expect(bySymbol.status).toBe(200);
    expect(bySymbol.body.data.instrumentId).toBe(instrument.id);

    const quote = await asUser(request(app).get(`/api/market/instruments/${instrument.id}/quote`));
    expect(quote.status).toBe(200);
    expect(quote.body.data).toHaveProperty('changePercent');

    const chart = await asUser(
      request(app).get(`/api/market/instruments/${instrument.id}/chart`).query({ range: '1D' }),
    );
    expect(chart.status).toBe(200);
    expect(chart.body.data.interval).toBe('5m');
    expect(Array.isArray(chart.body.data.points)).toBe(true);

    const today = new Date();
    const from = new Date(today.getTime() - 10 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const to = today.toISOString().slice(0, 10);
    const history = await asUser(
      request(app).get(`/api/market/instruments/${instrument.id}/history`).query({ from, to }),
    );
    expect(history.status).toBe(200);
    expect(history.body.data.points.length).toBeGreaterThan(0);
    expect(history.body.meta.dataNotice).toMatch(NOTICE);
  });

  it('hides inactive instruments and returns 404 for unknown ids', async () => {
    const instrument = await setupInstrument();
    await asAdmin(request(app).patch(`/api/admin/market/instruments/${instrument.id}`)).send({
      isActive: false,
    });

    const hidden = await asUser(request(app).get(`/api/market/instruments/${instrument.id}`));
    expect(hidden.status).toBe(404);
    expect(hidden.body.error.code).toBe('INSTRUMENT_NOT_FOUND');

    const unknown = await asUser(
      request(app).get('/api/market/instruments/00000000-0000-4000-8000-000000000000'),
    );
    expect(unknown.status).toBe(404);
  });

  it('validates query parameters', async () => {
    const badIds = await asUser(
      request(app).get('/api/market/quotes').query({ ids: 'not-a-uuid' }),
    );
    expect(badIds.status).toBe(400);
    expect(badIds.body.error.code).toBe('VALIDATION_ERROR');

    const badRange = await asUser(
      request(app)
        .get('/api/market/instruments/00000000-0000-4000-8000-000000000000/chart')
        .query({ range: '2D' }),
    );
    expect(badRange.status).toBe(400);

    const notFoundWithChart = await asUser(request(app).get('/api/market/search').query({ q: '' }));
    expect(notFoundWithChart.status).toBe(400);
  });
});
