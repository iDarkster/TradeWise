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
import * as instruments from '../../src/modules/trading-core/repositories/instrument.repository.js';

const app = buildApp();
const NOTICE = /unofficial third-party provider/;

let token;

beforeEach(async () => {
  await resetDatabase();
  resetQuoteState();
  setMarketDataProvider({
    name: 'stub',
    async getQuotes() {
      return [];
    },
    async getChart() {
      return { previousClose: null, points: [], asOf: new Date(), source: 'stub' };
    },
    async getProfile() {
      return null;
    },
    async validateSymbol(symbol) {
      return { valid: true, symbol, name: null, instrumentType: 'EQUITY' };
    },
  });

  const user = await registerUser(app);
  token = user.accessToken;
});

afterAll(async () => {
  resetMarketDataProvider();
  // pool is shared for the whole run; never closed by a single file
});

const asUser = (req) => req.set(authHeaders(token));

async function seedSectorFixtures() {
  const techUp = await createInstrument({ symbol: 'TECHUP', sector: 'Technology' });
  const techDown = await createInstrument({ symbol: 'TECHDOWN', sector: 'Technology' });
  const techFlat = await createInstrument({ symbol: 'TECHFLAT', sector: 'Technology' });
  const energy = await createInstrument({ symbol: 'ENERGY', sector: 'Energy' });
  const noSector = await createInstrument({ symbol: 'NOSECTOR' });
  const index = await createInstrument({
    symbol: 'NIFTY50',
    providerSymbol: '^NSEI',
    instrumentType: 'index',
    name: 'NIFTY 50',
  });

  await insertQuote(techUp.id, {
    price: '102.0000',
    previousClose: '100.0000',
    changePercent: '2.0000',
  });
  await insertQuote(techDown.id, {
    price: '99.0000',
    previousClose: '100.0000',
    changePercent: '-1.0000',
  });
  await insertQuote(techFlat.id, {
    price: '100.0000',
    previousClose: '100.0000',
    changePercent: '0.0000',
  });
  await insertQuote(energy.id, {
    price: '105.0000',
    previousClose: '100.0000',
    changePercent: '5.0000',
  });
  await insertQuote(noSector.id, { price: '100.0000', changePercent: '1.0000' });
  await insertQuote(index.id, { price: '20000.0000', changePercent: '3.0000' });

  return { techUp, techDown, techFlat, energy, noSector, index };
}

describe('GET /api/market/sectors', () => {
  it('requires authentication', async () => {
    const response = await request(app).get('/api/market/sectors');
    expect(response.status).toBe(401);
  });

  it('aggregates advancing/declining/unchanged with a SQL numeric average', async () => {
    await seedSectorFixtures();

    const response = await asUser(request(app).get('/api/market/sectors'));

    expect(response.status).toBe(200);
    expect(response.body.meta.dataNotice).toMatch(NOTICE);
    expect(response.body.data).toHaveLength(2);

    const technology = response.body.data.find((row) => row.sector === 'Technology');
    expect(technology).toEqual({
      sector: 'Technology',
      instrumentCount: 3,
      advancing: 1,
      declining: 1,
      unchanged: 1,
      // (2 - 1 + 0) / 3
      avgChangePercent: '0.3333',
    });
    expect(typeof technology.avgChangePercent).toBe('string');

    expect(response.body.data.map((row) => row.sector)).toEqual(['Energy', 'Technology']);
  });

  it('honours the whitelisted sort options', async () => {
    await seedSectorFixtures();

    const alphabetical = await asUser(
      request(app).get('/api/market/sectors').query({ sort: 'sector', order: 'asc' }),
    );
    expect(alphabetical.body.data.map((row) => row.sector)).toEqual(['Energy', 'Technology']);

    const byCount = await asUser(
      request(app).get('/api/market/sectors').query({ sort: 'instrumentCount', order: 'asc' }),
    );
    expect(byCount.body.data[0].sector).toBe('Energy');

    const invalid = await asUser(request(app).get('/api/market/sectors').query({ sort: 'price' }));
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('GET /api/market/stocks', () => {
  it('requires authentication', async () => {
    const response = await request(app).get('/api/market/stocks');
    expect(response.status).toBe(401);
  });

  it('paginates tradable equities with cached quotes only', async () => {
    const { index } = await seedSectorFixtures();
    await createInstrument({ symbol: 'NOQUOTE' });
    await createInstrument({ symbol: 'INACTIVE', isActive: false });

    const first = await asUser(request(app).get('/api/market/stocks').query({ pageSize: 2 }));
    expect(first.status).toBe(200);
    expect(first.body.data).toHaveLength(2);
    // 6 fixtures hold quotes, one is an index, one has no quote, one is inactive.
    expect(first.body.meta).toMatchObject({ page: 1, pageSize: 2, total: 5 });
    expect(first.body.meta.dataNotice).toMatch(NOTICE);
    expect(first.body.meta.asOf).toBeTruthy();

    const second = await asUser(
      request(app).get('/api/market/stocks').query({ pageSize: 2, page: 2 }),
    );
    expect(second.body.data).toHaveLength(2);
    expect(second.body.data[0].instrumentId).not.toBe(first.body.data[0].instrumentId);

    const symbols = [...first.body.data, ...second.body.data].map((row) => row.symbol);
    expect(symbols).not.toContain(index.symbol);
    expect(symbols).not.toContain('NOQUOTE');
    expect(symbols).not.toContain('INACTIVE');
  });

  it('filters by sector and by a wildcard-escaped query', async () => {
    await seedSectorFixtures();
    await createInstrument({ symbol: 'PERCENT', name: '50% Bank', sector: 'Financials' });
    await insertQuote((await instruments.findBySymbol('NSE', 'PERCENT')).id, {
      changePercent: '1.0000',
    });

    const sector = await asUser(
      request(app).get('/api/market/stocks').query({ sector: 'Technology' }),
    );
    expect(sector.body.data.map((row) => row.symbol).sort()).toEqual([
      'TECHDOWN',
      'TECHFLAT',
      'TECHUP',
    ]);

    // A bare % must be matched literally, not as an ILIKE wildcard.
    const escaped = await asUser(request(app).get('/api/market/stocks').query({ q: '%' }));
    expect(escaped.body.data.map((row) => row.symbol)).toEqual(['PERCENT']);

    const missing = await asUser(request(app).get('/api/market/stocks').query({ q: 'nothing' }));
    expect(missing.body.data).toHaveLength(0);
    expect(missing.body.meta.total).toBe(0);
  });

  it('sorts by whitelisted columns and rejects anything else', async () => {
    await seedSectorFixtures();

    const byPrice = await asUser(
      request(app).get('/api/market/stocks').query({ sort: 'price', order: 'desc' }),
    );
    const prices = byPrice.body.data.map((row) => Number(row.price));
    expect(prices).toEqual([...prices].sort((a, b) => b - a));

    const byChange = await asUser(
      request(app).get('/api/market/stocks').query({ sort: 'changePercent', order: 'desc' }),
    );
    expect(byChange.body.data[0].symbol).toBe('ENERGY');

    const invalid = await asUser(
      request(app).get('/api/market/stocks').query({ sort: 'name; drop table users' }),
    );
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR');

    const tooLarge = await asUser(request(app).get('/api/market/stocks').query({ pageSize: 51 }));
    expect(tooLarge.status).toBe(400);
  });

  it('adds sparklines when requested', async () => {
    const { techUp } = await seedSectorFixtures();
    await pool.query(
      `INSERT INTO price_history (instrument_id, trade_date, open, high, low, close, volume, source)
       VALUES ($1, '2026-11-19', 1, 1, 1, 101, 10, 'stub'), ($1, '2026-11-20', 1, 1, 1, 102, 10, 'stub')`,
      [techUp.id],
    );

    const response = await asUser(
      request(app).get('/api/market/stocks').query({ q: 'TECHUP', sparkline: 'true' }),
    );
    expect(response.body.data[0].sparkline).toEqual([101, 102]);
    expect(response.body.data[0]).toMatchObject({
      symbol: 'TECHUP',
      sector: 'Technology',
      instrumentType: 'equity',
      isStale: false,
    });
  });
});

describe('index names', () => {
  it('seeds and returns index display names', async () => {
    await instruments.create({
      exchange: 'NSE',
      symbol: 'NIFTY50',
      providerSymbol: '^NSEI',
      name: 'NIFTY 50',
      instrumentType: 'index',
    });
    await insertQuote((await instruments.findBySymbol('NSE', 'NIFTY50')).id, {
      price: '20000.0000',
      changePercent: '1.0000',
    });

    const indices = await asUser(request(app).get('/api/market/indices'));
    expect(indices.body.data[0].name).toBe('NIFTY 50');

    const search = await asUser(request(app).get('/api/market/search').query({ q: 'nifty 50' }));
    expect(search.body.data[0].name).toBe('NIFTY 50');
  });

  it('never lets profile sync overwrite a non-null name with null', async () => {
    const created = await instruments.create({
      exchange: 'NSE',
      symbol: 'BANKNIFTY',
      providerSymbol: '^NSEBANK',
      name: 'BANK NIFTY',
      instrumentType: 'index',
    });

    const updated = await instruments.applyProfile(created.id, {
      name: null,
      sector: null,
      industry: null,
      description: null,
      website: null,
    });

    expect(updated.name).toBe('BANK NIFTY');
  });
});
