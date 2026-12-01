import request from 'supertest';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setMarketStatusOverride } from '../../src/modules/trading-core/services/marketData/marketClock.service.js';
import { buildApp } from './helpers/app.js';
import { authHeaders, registerUser } from './helpers/auth.js';
import { pool, resetDatabase } from './helpers/db.js';
import {
  entriesFor,
  marketOrder,
  newClientOrderId,
  place,
  seedInstrument,
  tradesFor,
  walletFor,
} from './helpers/trading.js';

/**
 * Ownership checks on the mounted surface.
 *
 * The ported suites already cover ownership inside each service; these tests
 * walk the same paths over HTTP as a second account, because the host's session
 * means the caller identity is taken from a cookie rather than a token the test
 * controls — the one thing that could regress when the module changed hands.
 */
const app = buildApp();

beforeEach(async () => {
  await resetDatabase();
  setMarketStatusOverride('open');
});

afterEach(() => {
  setMarketStatusOverride(null);
});

afterAll(async () => {
  // The pool is shared for the whole run and is not closed here.
});

async function twoUsers() {
  const owner = await registerUser(app);
  const stranger = await registerUser(app);
  return { owner, stranger };
}

describe('cross-account access', () => {
  it('hides another account\'s wallet activity', async () => {
    const { owner, stranger } = await twoUsers();

    const response = await request(app)
      .get('/api/wallet/transactions')
      .set(authHeaders(stranger.accessToken));

    expect(response.status).toBe(200);
    const rows = response.body.data.items ?? response.body.data;

    // Only the stranger's own rows: the initial-credit entry of their wallet.
    const ownerEntries = await entriesFor(owner.user.id);
    const ownerEntryIds = ownerEntries.map((entry) => entry.id);
    expect(ownerEntryIds.length).toBeGreaterThan(0);
    expect(rows.map((row) => row.id)).not.toContain(ownerEntryIds[0]);

    const ownerWallet = await walletFor(owner.user.id);
    const strangerWallet = await walletFor(stranger.user.id);
    expect(ownerWallet.id).not.toBe(strangerWallet.id);
  });

  it('hides a watchlist owned by another account', async () => {
    const { owner, stranger } = await twoUsers();

    const lists = await request(app).get('/api/watchlists').set(authHeaders(owner.accessToken));
    const watchlistId = lists.body.data[0].id;

    for (const call of [
      request(app).get(`/api/watchlists/${watchlistId}/items`),
      request(app).patch(`/api/watchlists/${watchlistId}`).send({ name: 'stolen' }),
      request(app).delete(`/api/watchlists/${watchlistId}`),
    ]) {
      const response = await call.set(authHeaders(stranger.accessToken));
      expect(response.status).toBe(404);
    }
  });

  it('hides another account\'s order and refuses to cancel it', async () => {
    const { owner, stranger } = await twoUsers();
    const instrument = await seedInstrument({ symbol: 'IDOR', price: '100.0000' });

    const placed = await place(app, owner.accessToken, {
      instrumentId: instrument.id,
      side: 'BUY',
      orderType: 'LIMIT',
      quantity: 1,
      limitPrice: '90.0000',
      clientOrderId: newClientOrderId(),
    });
    expect(placed.status).toBe(201);
    const orderId = placed.body.data.order.id;

    const read = await request(app)
      .get(`/api/orders/${orderId}`)
      .set(authHeaders(stranger.accessToken));
    expect(read.status).toBe(404);

    const cancel = await request(app)
      .post(`/api/orders/${orderId}/cancel`)
      .set(authHeaders(stranger.accessToken));
    expect(cancel.status).toBe(404);

    const stillThere = await pool.query('SELECT status FROM orders WHERE id = $1', [orderId]);
    expect(stillThere.rows[0].status).toBe('PENDING');
  });

  it('hides another account\'s trade', async () => {
    const { owner, stranger } = await twoUsers();
    const instrument = await seedInstrument({ symbol: 'IDORT', price: '100.0000' });

    await marketOrder(app, owner.accessToken, { instrumentId: instrument.id, side: 'BUY', quantity: 1 });
    const [trade] = await tradesFor(owner.user.id);

    const response = await request(app)
      .get(`/api/trades/${trade.id}`)
      .set(authHeaders(stranger.accessToken));
    expect(response.status).toBe(404);
  });

  it('does not leak another account\'s holding through the portfolio', async () => {
    const { owner, stranger } = await twoUsers();
    const instrument = await seedInstrument({ symbol: 'IDORP', price: '100.0000' });

    await marketOrder(app, owner.accessToken, { instrumentId: instrument.id, side: 'BUY', quantity: 2 });

    const response = await request(app)
      .get(`/api/portfolio/holdings/by-instrument/${instrument.id}`)
      .set(authHeaders(stranger.accessToken));

    expect(response.status).toBe(200);
    expect(response.body.data.holding).toBeNull();
  });

  it('scopes admin wallet inspection to the addressed account', async () => {
    const { owner, stranger } = await twoUsers();

    const response = await request(app)
      .get(`/api/admin/users/${owner.user.id}/wallet`)
      .set(authHeaders(stranger.accessToken));

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('FORBIDDEN');
  });
});
