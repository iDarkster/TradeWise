import { authHeaders } from './helpers/auth.js';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from './helpers/app.js';
import {
  DEFAULT_WATCHLIST_NAME,
  MAX_ITEMS_PER_WATCHLIST,
  MAX_WATCHLISTS_PER_USER,
} from '../../src/modules/trading-core/config/watchlists.js';
import { getWatchlistItems } from '../../src/modules/trading-core/services/watchlist.service.js';
import {
  resetMarketDataProvider,
  setMarketDataProvider,
} from '../../src/modules/trading-core/services/marketData/providers/index.js';
import { registerUser } from './helpers/auth.js';
import { createInstrument, createStubProvider, insertQuote } from './helpers/market.js';
import { pool, resetDatabase } from './helpers/db.js';

const app = buildApp();

const auth = authHeaders;

async function newUser(overrides = {}) {
  const registration = await registerUser(app, overrides);
  expect(registration.response.status).toBe(201);
  return registration.accessToken;
}

async function defaultList(token) {
  const response = await request(app).get('/api/watchlists').set(auth(token));
  expect(response.status).toBe(200);
  return response.body.data.find((list) => list.isDefault);
}

async function createList(token, name) {
  const response = await request(app).post('/api/watchlists').set(auth(token)).send({ name });
  return response;
}

async function addItem(token, watchlistId, instrumentId) {
  return request(app)
    .post(`/api/watchlists/${watchlistId}/items`)
    .set(auth(token))
    .send({ instrumentId });
}

async function seedHistory(instrumentId, closes = [100, 101, 102, 103, 104]) {
  const boundary = 0;
  const values = [];
  const params = [instrumentId];
  closes.forEach((close, index) => {
    params.push(`2026-01-${String(index + 1).padStart(2, '0')}`, close, close, close, close);
    const base = index * 5 + 2;
    values.push(
      `($1, $${base}, $${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, 1000, 'stub')`,
    );
  });
  void boundary;
  await pool.query(
    `INSERT INTO price_history (instrument_id, trade_date, open, high, low, close, volume, source)
     VALUES ${values.join(', ')}
     ON CONFLICT (instrument_id, trade_date) DO NOTHING`,
    params,
  );
}

beforeEach(async () => {
  await resetDatabase();
  setMarketDataProvider(createStubProvider());
});

afterEach(() => {
  resetMarketDataProvider();
});

describe('default watchlist', () => {
  it('creates "My Watchlist" on first read and never duplicates it', async () => {
    const token = await newUser();

    const first = await request(app).get('/api/watchlists').set(auth(token));
    expect(first.status).toBe(200);
    expect(first.body.success).toBe(true);
    expect(first.body.data).toHaveLength(1);
    expect(first.body.data[0]).toMatchObject({
      name: DEFAULT_WATCHLIST_NAME,
      isDefault: true,
      itemCount: 0,
    });
    expect(first.body.meta).toEqual({
      maxWatchlists: MAX_WATCHLISTS_PER_USER,
      maxItemsPerWatchlist: MAX_ITEMS_PER_WATCHLIST,
    });

    const second = await request(app).get('/api/watchlists').set(auth(token));
    expect(second.body.data).toHaveLength(1);
    expect(second.body.data[0].id).toBe(first.body.data[0].id);
  });

  it('creates exactly one default under 10 parallel first requests', async () => {
    const token = await newUser();

    const responses = await Promise.all(
      Array.from({ length: 10 }, () => request(app).get('/api/watchlists').set(auth(token))),
    );
    expect(responses.every((response) => response.status === 200)).toBe(true);

    const { rows } = await pool.query(
      `SELECT count(*)::int AS total,
              count(*) FILTER (WHERE is_default)::int AS defaults
         FROM watchlists`,
    );
    expect(rows[0].total).toBe(1);
    expect(rows[0].defaults).toBe(1);
  });
});

describe('auth and validation', () => {
  it('requires authentication on every watchlist route', async () => {
    const id = '11111111-1111-4111-8111-111111111111';
    const instrumentId = '22222222-2222-4222-8222-222222222222';
    const cases = [
      ['get', '/api/watchlists'],
      ['get', '/api/watchlists/membership?instrumentIds=' + instrumentId],
      ['post', '/api/watchlists'],
      ['patch', `/api/watchlists/${id}`],
      ['delete', `/api/watchlists/${id}`],
      ['get', `/api/watchlists/${id}/items`],
      ['post', `/api/watchlists/${id}/items`],
      ['delete', `/api/watchlists/${id}/items/${instrumentId}`],
    ];

    for (const [method, path] of cases) {
      const response = await request(app)[method](path).send({ name: 'Stocks' });
      expect(response.status, `${method} ${path}`).toBe(401);
      // The host's session middleware answers first: it owns the 401 envelope.
    expect(response.body.error.code).toBe('UNAUTHENTICATED');
    }
  });

  it('rejects blank, over-long and invalid ids with the envelope', async () => {
    const token = await newUser();

    expect((await createList(token, '   ')).status).toBe(400);
    expect((await createList(token, 'a'.repeat(41))).status).toBe(400);
    expect((await createList(token, 'x'.repeat(200))).status).toBe(400);

    const badId = await request(app).get('/api/watchlists/not-a-uuid/items').set(auth(token));
    expect(badId.status).toBe(400);
    expect(badId.body.error.code).toBe('VALIDATION_ERROR');

    const badMembership = await request(app)
      .get('/api/watchlists/membership?instrumentIds=nope')
      .set(auth(token));
    expect(badMembership.status).toBe(400);
  });
});

describe('list lifecycle', () => {
  it('normalises names and enforces the 10-list limit', async () => {
    const token = await newUser();
    await defaultList(token);

    const created = await createList(token, '  Long   Term\tStocks  ');
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({ name: 'Long Term Stocks', itemCount: 0 });
    expect(created.body.data.isDefault).toBe(false);

    for (let index = 2; index < MAX_WATCHLISTS_PER_USER; index += 1) {
      expect((await createList(token, `List ${index}`)).status).toBe(201);
    }

    const over = await createList(token, 'One too many');
    expect(over.status).toBe(409);
    expect(over.body.error.code).toBe('WATCHLIST_LIMIT_REACHED');
  });

  it('admits exactly the remaining capacity under parallel creates', async () => {
    const token = await newUser();
    await defaultList(token);
    for (let index = 1; index < MAX_WATCHLISTS_PER_USER - 1; index += 1) {
      expect((await createList(token, `Seed ${index}`)).status).toBe(201);
    }

    const responses = await Promise.all(
      Array.from({ length: 6 }, (_, index) => createList(token, `Parallel ${index}`)),
    );
    expect(responses.filter((response) => response.status === 201)).toHaveLength(1);
    expect(responses.filter((response) => response.status === 409)).toHaveLength(5);

    const { rows } = await pool.query('SELECT count(*)::int AS total FROM watchlists');
    expect(rows[0].total).toBe(MAX_WATCHLISTS_PER_USER);
  });

  it('rejects case-insensitive duplicate names', async () => {
    const token = await newUser();
    await defaultList(token);
    expect((await createList(token, 'Tech')).status).toBe(201);

    const duplicate = await createList(token, 'tEcH');
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe('WATCHLIST_NAME_TAKEN');

    const ownName = await createList(token, 'my watchlist');
    expect(ownName.status).toBe(409);
  });

  it('allows a case-only rename of the same list and renames the default', async () => {
    const token = await newUser();
    const list = await defaultList(token);

    const renamed = await request(app)
      .patch(`/api/watchlists/${list.id}`)
      .set(auth(token))
      .send({ name: 'MY WATCHLIST' });
    expect(renamed.status).toBe(200);
    expect(renamed.body.data.name).toBe('MY WATCHLIST');
    expect(renamed.body.data.isDefault).toBe(true);

    expect((await createList(token, 'Second')).status).toBe(201);
    const second = (await request(app).get('/api/watchlists').set(auth(token))).body.data.find(
      (item) => !item.isDefault,
    );

    const conflict = await request(app)
      .patch(`/api/watchlists/${second.id}`)
      .set(auth(token))
      .send({ name: 'my watchlist' });
    expect(conflict.status).toBe(409);
    expect(conflict.body.error.code).toBe('WATCHLIST_NAME_TAKEN');
  });

  it('deletes a list and its items, but protects the default list', async () => {
    const token = await newUser();
    const list = await defaultList(token);
    const instrument = await createInstrument({ symbol: 'AAA' });
    await addItem(token, list.id, instrument.id);

    const protectedResponse = await request(app)
      .delete(`/api/watchlists/${list.id}`)
      .set(auth(token));
    expect(protectedResponse.status).toBe(409);
    expect(protectedResponse.body.error.code).toBe('DEFAULT_WATCHLIST_PROTECTED');

    const created = await createList(token, 'Removable');
    const id = created.body.data.id;
    await addItem(token, id, instrument.id);

    const deleted = await request(app).delete(`/api/watchlists/${id}`).set(auth(token));
    expect(deleted.status).toBe(200);
    expect(deleted.body.data).toEqual({ deleted: true });

    const { rows } = await pool.query(
      'SELECT count(*)::int AS total FROM watchlist_items WHERE watchlist_id = $1',
      [id],
    );
    expect(rows[0].total).toBe(0);

    const again = await request(app).delete(`/api/watchlists/${id}`).set(auth(token));
    expect(again.status).toBe(404);
    expect(again.body.error.code).toBe('WATCHLIST_NOT_FOUND');
  });

  it('supports emoji names and strips control characters', async () => {
    const token = await newUser();
    await defaultList(token);

    const emoji = await createList(token, '📈 Movers');
    expect(emoji.status).toBe(201);
    expect(emoji.body.data.name).toBe('📈 Movers');

    const cleaned = await createList(token, 'Clean\u0007Name');
    expect(cleaned.status).toBe(201);
    expect(cleaned.body.data.name).toBe('Clean Name');
  });
});

describe('items', () => {
  it('adds idempotently, removes idempotently and keeps counts accurate', async () => {
    const token = await newUser();
    const list = await defaultList(token);
    const instrument = await createInstrument({ symbol: 'IDEM' });

    const first = await addItem(token, list.id, instrument.id);
    expect(first.status).toBe(201);
    expect(first.body.data.alreadyPresent).toBe(false);
    expect(first.body.data.item.instrument).toMatchObject({
      id: instrument.id,
      symbol: 'IDEM',
      isActive: true,
    });

    const second = await addItem(token, list.id, instrument.id);
    expect(second.status).toBe(200);
    expect(second.body.data.alreadyPresent).toBe(true);

    const items = await request(app).get(`/api/watchlists/${list.id}/items`).set(auth(token));
    expect(items.body.data.items).toHaveLength(1);
    expect(items.body.data.watchlist.itemCount).toBeUndefined();
    const lists = await request(app).get('/api/watchlists').set(auth(token));
    expect(lists.body.data[0].itemCount).toBe(1);

    const removed = await request(app)
      .delete(`/api/watchlists/${list.id}/items/${instrument.id}`)
      .set(auth(token));
    expect(removed.status).toBe(200);
    expect(removed.body.data).toEqual({ removed: true });

    const again = await request(app)
      .delete(`/api/watchlists/${list.id}/items/${instrument.id}`)
      .set(auth(token));
    expect(again.status).toBe(200);
    expect(again.body.data).toEqual({ removed: false });
  });

  it('rejects unknown and inactive instruments but allows indices', async () => {
    const token = await newUser();
    const list = await defaultList(token);

    const unknown = await addItem(token, list.id, '33333333-3333-4333-8333-333333333333');
    expect(unknown.status).toBe(404);
    expect(unknown.body.error.code).toBe('INSTRUMENT_NOT_FOUND');

    const inactive = await createInstrument({ symbol: 'DEAD', isActive: false });
    const inactiveResponse = await addItem(token, list.id, inactive.id);
    expect(inactiveResponse.status).toBe(409);
    expect(inactiveResponse.body.error.code).toBe('INSTRUMENT_NOT_AVAILABLE');

    const index = await createInstrument({
      symbol: 'NIFTY50',
      instrumentType: 'index',
      name: 'NIFTY 50',
    });
    const indexResponse = await addItem(token, list.id, index.id);
    expect(indexResponse.status).toBe(201);
    expect(indexResponse.body.data.item.instrument.instrumentType).toBe('index');
  });

  it('enforces the 50-item limit', async () => {
    const token = await newUser();
    const list = await defaultList(token);

    for (let index = 0; index < MAX_ITEMS_PER_WATCHLIST; index += 1) {
      const instrument = await createInstrument({ symbol: `FULL${index}` });
      expect((await addItem(token, list.id, instrument.id)).status).toBe(201);
    }

    const extra = await createInstrument({ symbol: 'OVERFLOW' });
    const response = await addItem(token, list.id, extra.id);
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('WATCHLIST_FULL');
  });

  it('admits exactly the remaining capacity under parallel distinct adds', async () => {
    const token = await newUser();
    const list = await defaultList(token);

    const instruments = [];
    for (let index = 0; index < 40; index += 1) {
      instruments.push(await createInstrument({ symbol: `BASE${index}` }));
    }
    for (const instrument of instruments) {
      expect((await addItem(token, list.id, instrument.id)).status).toBe(201);
    }

    const extras = [];
    for (let index = 0; index < 12; index += 1) {
      extras.push(await createInstrument({ symbol: `RACE${index}` }));
    }

    const responses = await Promise.all(
      extras.map((instrument) => addItem(token, list.id, instrument.id)),
    );
    const created = responses.filter((response) => response.status === 201);
    const full = responses.filter((response) => response.status === 409);

    expect(created).toHaveLength(10);
    expect(full).toHaveLength(2);
    expect(full.every((response) => response.body.error.code === 'WATCHLIST_FULL')).toBe(true);

    const { rows } = await pool.query(
      'SELECT count(*)::int AS total FROM watchlist_items WHERE watchlist_id = $1',
      [list.id],
    );
    expect(rows[0].total).toBe(MAX_ITEMS_PER_WATCHLIST);
  });

  it('creates one row for parallel duplicate adds', async () => {
    const token = await newUser();
    const list = await defaultList(token);
    const instrument = await createInstrument({ symbol: 'DUP' });

    const responses = await Promise.all(
      Array.from({ length: 5 }, () => addItem(token, list.id, instrument.id)),
    );
    expect(responses.filter((response) => response.status === 201)).toHaveLength(1);
    expect(responses.filter((response) => response.status === 200)).toHaveLength(4);
    expect(responses.every((response) => response.body.data.alreadyPresent !== undefined)).toBe(
      true,
    );

    const { rows } = await pool.query(
      'SELECT count(*)::int AS total FROM watchlist_items WHERE watchlist_id = $1',
      [list.id],
    );
    expect(rows[0].total).toBe(1);
  });
});

describe('items response', () => {
  it('returns quotes, sparklines, as-of and the data notice', async () => {
    const token = await newUser();
    const list = await defaultList(token);
    const equity = await createInstrument({ symbol: 'Q1', name: 'Quote One' });
    await insertQuote(equity.id, { price: '250.5000', changePercent: '1.2500' });
    await seedHistory(equity.id);

    await addItem(token, list.id, equity.id);
    const response = await request(app).get(`/api/watchlists/${list.id}/items`).set(auth(token));

    expect(response.status).toBe(200);
    expect(response.body.data.watchlist).toMatchObject({
      id: list.id,
      name: DEFAULT_WATCHLIST_NAME,
      isDefault: true,
    });
    const item = response.body.data.items[0];
    expect(item.instrument).toMatchObject({
      symbol: 'Q1',
      name: 'Quote One',
      isActive: true,
      isTradable: true,
    });
    expect(item.quote.price).toBe('250.5000');
    expect(typeof item.quote.price).toBe('string');
    expect(typeof item.quote.changePercent).toBe('string');
    expect(item.sparkline).toHaveLength(5);
    expect(response.body.meta).toMatchObject({ count: 1, isStale: false });
    expect(response.body.meta.dataNotice).toMatch(/educational use only/);
    expect(response.body.meta.asOf).toBeTruthy();
  });

  it('flags stale quotes without failing the request', async () => {
    const token = await newUser();
    const list = await defaultList(token);
    const equity = await createInstrument({ symbol: 'STALE' });
    await insertQuote(equity.id, {
      price: '100.0000',
      fetchedAt: new Date(Date.now() - 20 * 60_000),
      providerTime: new Date(Date.now() - 20 * 60_000),
    });
    const provider = createStubProvider();
    provider.failQuotes = new Error('provider down');
    setMarketDataProvider(provider);

    await addItem(token, list.id, equity.id);
    const response = await request(app).get(`/api/watchlists/${list.id}/items`).set(auth(token));

    expect(response.status).toBe(200);
    expect(response.body.data.items[0].quote.isStale).toBe(true);
    expect(response.body.meta.isStale).toBe(true);
    expect(response.body.meta.quotesUnavailable).toBeUndefined();
  });

  it('degrades to quote:null + meta flag when the quote service fails', async () => {
    const token = await newUser();
    const list = await defaultList(token);
    const equity = await createInstrument({ symbol: 'DOWN' });
    await addItem(token, list.id, equity.id);

    const { rows } = await pool.query('SELECT user_id FROM watchlists WHERE id = $1', [list.id]);
    const result = await getWatchlistItems({
      userId: rows[0].user_id,
      watchlistId: list.id,
      sort: 'addedAt',
      order: 'desc',
      loadQuotes: vi.fn().mockRejectedValue(new Error('market data down')),
      loadSparklines: vi.fn().mockResolvedValue({}),
    });

    expect(result.items[0].quote).toBeNull();
    expect(result.items[0].sparkline).toEqual([]);
    expect(result.meta.quotesUnavailable).toBe(true);
  });

  it('keeps inactive instruments in the list with no quote or selection', async () => {
    const token = await newUser();
    const list = await defaultList(token);
    const equity = await createInstrument({ symbol: 'GONE' });
    await insertQuote(equity.id);
    await addItem(token, list.id, equity.id);

    await pool.query('UPDATE instruments SET is_active = false WHERE id = $1', [equity.id]);
    const response = await request(app).get(`/api/watchlists/${list.id}/items`).set(auth(token));

    expect(response.status).toBe(200);
    expect(response.body.data.items).toHaveLength(1);
    expect(response.body.data.items[0].instrument.isActive).toBe(false);
    expect(response.body.data.items[0].quote).toBeNull();
  });

  it('sorts by price with nulls last and rejects unknown sort keys', async () => {
    const token = await newUser();
    const list = await defaultList(token);
    const high = await createInstrument({ symbol: 'HIGH' });
    const low = await createInstrument({ symbol: 'LOW' });
    const inactive = await createInstrument({ symbol: 'OFF', isActive: false });
    await insertQuote(high.id, { price: '200.0000' });
    await insertQuote(low.id, { price: '100.0000' });

    for (const instrument of [high, low, inactive]) {
      if (instrument.is_active) await addItem(token, list.id, instrument.id);
    }
    // The inactive instrument can never be added through the API, so seed it
    // directly to exercise the "no quote" ordering path.
    await pool.query(`INSERT INTO watchlist_items (watchlist_id, instrument_id) VALUES ($1, $2)`, [
      list.id,
      inactive.id,
    ]);

    const ascending = await request(app)
      .get(`/api/watchlists/${list.id}/items?sort=price&order=asc`)
      .set(auth(token));
    expect(ascending.status).toBe(200);
    expect(ascending.body.data.items.map((item) => item.instrument.symbol)).toEqual([
      'LOW',
      'HIGH',
      'OFF',
    ]);

    const descending = await request(app)
      .get(`/api/watchlists/${list.id}/items?sort=price&order=desc`)
      .set(auth(token));
    expect(descending.body.data.items.map((item) => item.instrument.symbol)).toEqual([
      'HIGH',
      'LOW',
      'OFF',
    ]);

    const bySymbol = await request(app)
      .get(`/api/watchlists/${list.id}/items?sort=symbol&order=asc`)
      .set(auth(token));
    expect(bySymbol.body.data.items.map((item) => item.instrument.symbol)).toEqual([
      'HIGH',
      'LOW',
      'OFF',
    ]);

    const byName = await request(app)
      .get(`/api/watchlists/${list.id}/items?sort=name&order=desc`)
      .set(auth(token));
    expect(byName.status).toBe(200);
    expect(byName.body.data.items).toHaveLength(3);

    const invalid = await request(app)
      .get(`/api/watchlists/${list.id}/items?sort=volume`)
      .set(auth(token));
    expect(invalid.status).toBe(400);
  });
});

describe('membership', () => {
  it('returns only the caller lists and validates the batch', async () => {
    const token = await newUser();
    const list = await defaultList(token);
    const first = await createInstrument({ symbol: 'M1' });
    const second = await createInstrument({ symbol: 'M2' });
    await addItem(token, list.id, first.id);

    const response = await request(app)
      .get(`/api/watchlists/membership?instrumentIds=${first.id},${second.id}`)
      .set(auth(token));
    expect(response.status).toBe(200);
    expect(response.body.data[first.id]).toEqual([list.id]);
    expect(response.body.data[second.id]).toBeUndefined();

    const tooMany = Array.from(
      { length: 51 },
      (_, index) => `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
    ).join(',');
    const over = await request(app)
      .get(`/api/watchlists/membership?instrumentIds=${tooMany}`)
      .set(auth(token));
    expect(over.status).toBe(400);
  });
});

describe('isolation', () => {
  it('never exposes another user list or items', async () => {
    const owner = await newUser();
    const intruder = await newUser();
    const list = await defaultList(owner);
    const instrument = await createInstrument({ symbol: 'PRIVATE' });
    await addItem(owner, list.id, instrument.id);

    const itsMembership = await request(app)
      .get(`/api/watchlists/membership?instrumentIds=${instrument.id}`)
      .set(auth(intruder));
    expect(itsMembership.body.data).toEqual({});

    const cases = [
      ['get', `/api/watchlists/${list.id}/items`],
      ['patch', `/api/watchlists/${list.id}`, { name: 'Hijacked' }],
      ['delete', `/api/watchlists/${list.id}`],
      ['post', `/api/watchlists/${list.id}/items`, { instrumentId: instrument.id }],
      ['delete', `/api/watchlists/${list.id}/items/${instrument.id}`],
    ];

    for (const [method, path, body] of cases) {
      const response = await request(app)[method](path)
        .set(auth(intruder))
        .send(body ?? {});
      expect(response.status, `${method} ${path}`).toBe(404);
      expect(response.body.error.code).toBe('WATCHLIST_NOT_FOUND');
    }

    const stillThere = await request(app).get(`/api/watchlists/${list.id}/items`).set(auth(owner));
    expect(stillThere.body.data.items).toHaveLength(1);
  });

  it('does not interact with wallet balances or trading records', async () => {
    const token = await newUser();
    const list = await defaultList(token);
    const instrument = await createInstrument({ symbol: 'SEP' });
    await insertQuote(instrument.id, { price: '100.0000' });

    const before = await pool.query(
      `SELECT (SELECT count(*)::int FROM wallet_transactions) AS ledger,
              (SELECT available_balance FROM wallets LIMIT 1) AS balance`,
    );

    await addItem(token, list.id, instrument.id);
    await request(app).get(`/api/watchlists/${list.id}/items`).set(auth(token));

    const after = await pool.query(
      `SELECT (SELECT count(*)::int FROM wallet_transactions) AS ledger,
              (SELECT count(*)::int FROM orders) AS orders,
              (SELECT available_balance FROM wallets LIMIT 1) AS balance`,
    );
    expect(after.rows[0].ledger).toBe(before.rows[0].ledger);
    expect(after.rows[0].orders).toBe(0);
    expect(after.rows[0].balance).toBe(before.rows[0].balance);

    const order = await request(app).post('/api/orders').set(auth(token)).send({
      instrumentId: instrument.id,
      side: 'BUY',
      orderType: 'MARKET',
      quantity: 1,
      clientOrderId: 'tw-watchlist-separation-1',
    });
    expect(order.status).toBe(201);

    const items = await request(app).get(`/api/watchlists/${list.id}/items`).set(auth(token));
    expect(items.body.data.items).toHaveLength(1);
  });
});

describe('rate limiting', () => {
  it('returns the standard 429 envelope after 60 writes in a minute', async () => {
    const token = await newUser();
    const list = await defaultList(token);

    const statuses = [];
    for (let index = 0; index < 61; index += 1) {
      const response = await request(app)
        .patch(`/api/watchlists/${list.id}`)
        .set(auth(token))
        .send({ name: 'Renamed' });
      statuses.push(response.status);
      if (response.status === 429) {
        expect(response.body).toMatchObject({
          success: false,
          error: { code: 'RATE_LIMITED' },
        });
      }
    }

    expect(statuses.filter((status) => status === 200)).toHaveLength(60);
    expect(statuses[60]).toBe(429);
  });
});
