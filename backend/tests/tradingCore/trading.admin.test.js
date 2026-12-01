import { authHeaders } from './helpers/auth.js';
import request from 'supertest';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from './helpers/app.js';
import { withAdvisoryLock } from '../../src/modules/trading-core/services/marketData/marketSync.service.js';
import { setMarketStatusOverride } from '../../src/modules/trading-core/services/marketData/marketClock.service.js';
import {
  TRADING_LOCK_KEYS,
  runExpiryPass,
  runMatchingPass,
} from '../../src/modules/trading-core/services/trading/matching.service.js';
import { createAdmin, registerUser, uniqueEmail } from './helpers/auth.js';
import { pool, resetDatabase } from './helpers/db.js';
import {
  newClientOrderId,
  ordersFor,
  place,
  seedInstrument,
  seedStalePendingBuyOrder,
  setQuote,
  setTradingConfig,
  tradesFor,
  walletFor,
} from './helpers/trading.js';

const app = buildApp();

beforeEach(async () => {
  await resetDatabase();
  setMarketStatusOverride('closed');
});

afterEach(() => {
  setMarketStatusOverride(null);
});

afterAll(async () => {
  // pool is shared for the whole run; never closed by a single file
});

const get = (path, token) => request(app).get(path).set(authHeaders(token));
const post = (path, token) => request(app).post(path).set(authHeaders(token));
const put = (path, token, body) =>
  request(app).put(path).set(authHeaders(token)).send(body);

async function newUser(prefix = 'admin-test') {
  const { user, accessToken } = await registerUser(app, { email: uniqueEmail(prefix) });
  return { user, token: accessToken };
}

const CONFIG = {
  mode: 'PRACTICE',
  priceBandPercent: '20',
  maxOrderValue: '10000000.0000',
  pendingOrderExpiryDays: 7,
  maxPendingOrdersPerUser: 50,
};

describe('admin RBAC', () => {
  it('returns 403 for non-admins on every trading admin route', async () => {
    const { token } = await newUser('rbac');

    const calls = [
      () => get('/api/admin/trading/orders', token),
      () => get('/api/admin/trading/stats', token),
      () => get('/api/admin/trading/config', token),
      () => put('/api/admin/trading/config', token, CONFIG),
      () => post('/api/admin/trading/match', token),
      () => post('/api/admin/trading/reconcile', token),
    ];

    for (const call of calls) {
      const response = await call();
      expect(response.status).toBe(403);
    }
  });

  it('rejects anonymous access', async () => {
    const response = await request(app).get('/api/admin/trading/stats');
    expect(response.status).toBe(401);
  });
});

describe('admin monitoring', () => {
  it('lists platform-wide orders with filters', async () => {
    const admin = await createAdmin(app);
    const alice = await newUser('admin-a');
    const bob = await newUser('admin-b');
    const instrument = await seedInstrument({ symbol: 'ADM1', price: '100.0000' });

    await place(app, alice.token, {
      instrumentId: instrument.id,
      side: 'BUY',
      orderType: 'MARKET',
      quantity: 1,
      clientOrderId: newClientOrderId(),
    });
    await place(app, bob.token, {
      instrumentId: instrument.id,
      side: 'BUY',
      orderType: 'LIMIT',
      quantity: 1,
      limitPrice: '90.0000',
      clientOrderId: newClientOrderId(),
    });

    const all = await get('/api/admin/trading/orders', admin.accessToken);
    expect(all.status).toBe(200);
    expect(all.body.meta.total).toBe(2);

    const byUser = await get(`/api/admin/trading/orders?userId=${bob.user.id}`, admin.accessToken);
    expect(byUser.body.data).toHaveLength(1);
    expect(byUser.body.data[0].instrument.symbol).toBe('ADM1');

    const pending = await get('/api/admin/trading/orders?status=pending', admin.accessToken);
    expect(pending.body.data).toHaveLength(1);
    expect(pending.body.data[0].status).toBe('PENDING');
  });

  it('reports stats including job state and mode', async () => {
    const admin = await createAdmin(app);
    const user = await newUser('admin-stats');
    const instrument = await seedInstrument({ symbol: 'ADM2', price: '100.0000' });

    await place(app, user.token, {
      instrumentId: instrument.id,
      side: 'BUY',
      orderType: 'MARKET',
      quantity: 10,
      clientOrderId: newClientOrderId(),
    });
    await place(app, user.token, {
      instrumentId: instrument.id,
      side: 'BUY',
      orderType: 'LIMIT',
      quantity: 1,
      limitPrice: '80.0000',
      clientOrderId: newClientOrderId(),
    });

    const response = await get('/api/admin/trading/stats', admin.accessToken);
    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({
      ordersByStatus: { PENDING: 1, EXECUTED: 1, CANCELLED: 0, REJECTED: 0 },
      tradesToday: 1,
      pendingOrders: 1,
      activeTraders: 1,
      tradingMode: 'PRACTICE',
    });
    expect(response.body.data.turnoverToday).toBe('1000.0000');
    expect(response.body.data.lastMatchingRun).toBeNull();
    expect(response.body.data.lastExpiryRun).toBeNull();

    await post('/api/admin/trading/match', admin.accessToken);
    const after = await get('/api/admin/trading/stats', admin.accessToken);
    expect(after.body.data.lastMatchingRun).not.toBeNull();
  });
});

describe('admin trading configuration', () => {
  it('reads defaults, validates updates, audits and applies them to new decisions', async () => {
    const admin = await createAdmin(app);

    const initial = await get('/api/admin/trading/config', admin.accessToken);
    expect(initial.body.data).toEqual(CONFIG);

    const invalid = [
      { ...CONFIG, mode: 'TURBO' },
      { ...CONFIG, priceBandPercent: '0' },
      { ...CONFIG, priceBandPercent: '101' },
      { ...CONFIG, maxOrderValue: '1.0000' },
      { ...CONFIG, maxOrderValue: 100 },
      { ...CONFIG, pendingOrderExpiryDays: 0 },
      { ...CONFIG, maxPendingOrdersPerUser: 5000 },
    ];
    for (const body of invalid) {
      const response = await put('/api/admin/trading/config', admin.accessToken, body);
      expect(response.status).toBe(400);
    }

    const { rows: beforeAudit } = await pool.query(
      "SELECT count(*)::int AS count FROM admin_audit_log WHERE action = 'trading.config.update'",
    );
    expect(beforeAudit[0].count).toBe(0);

    const update = await put('/api/admin/trading/config', admin.accessToken, {
      mode: 'REALISTIC',
      priceBandPercent: '10',
      maxOrderValue: '500000.0000',
      pendingOrderExpiryDays: 3,
      maxPendingOrdersPerUser: 10,
    });
    expect(update.status).toBe(200);
    expect(update.body.data).toEqual({
      mode: 'REALISTIC',
      priceBandPercent: '10',
      maxOrderValue: '500000.0000',
      pendingOrderExpiryDays: 3,
      maxPendingOrdersPerUser: 10,
    });

    const { rows: audit } = await pool.query(
      "SELECT * FROM admin_audit_log WHERE action = 'trading.config.update' ORDER BY created_at DESC LIMIT 1",
    );
    expect(audit).toHaveLength(1);
    expect(audit[0].actor_id).toBe(admin.id);
    expect(audit[0].details).toMatchObject({
      key: 'trading_config',
      next: { mode: 'REALISTIC', priceBandPercent: '10' },
      previous: { mode: 'PRACTICE' },
    });

    // The change is live for new decisions: a MARKET order is now rejected
    // while the market is closed.
    const user = await newUser('cfg');
    const instrument = await seedInstrument({ symbol: 'CFG1', price: '100.0000' });
    const placed = await place(app, user.token, {
      instrumentId: instrument.id,
      side: 'BUY',
      orderType: 'MARKET',
      quantity: 1,
      clientOrderId: newClientOrderId(),
    });
    expect(placed.body.data.order.status).toBe('REJECTED');
    expect(placed.body.data.order.statusReason).toBe('MARKET_CLOSED');
  });
});

describe('manual job triggers', () => {
  it('executes a pending order through the match endpoint', async () => {
    const admin = await createAdmin(app);
    const user = await newUser('match-now');
    const instrument = await seedInstrument({ symbol: 'MATCH1', price: '100.0000' });

    await place(app, user.token, {
      instrumentId: instrument.id,
      side: 'BUY',
      orderType: 'LIMIT',
      quantity: 1,
      limitPrice: '95.0000',
      clientOrderId: newClientOrderId(),
    });
    await setQuote(instrument.id, { price: '94.0000' });

    const response = await post('/api/admin/trading/match', admin.accessToken);
    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({ skipped: false, ordersSeen: 1, executed: 1 });

    const [order] = await ordersFor(user.user.id);
    expect(order.status).toBe('EXECUTED');
  });

  it('runs reconciliation through the admin endpoint', async () => {
    const admin = await createAdmin(app);
    const user = await newUser('recon-now');
    const instrument = await seedInstrument({ symbol: 'RECON1', price: '100.0000' });
    await place(app, user.token, {
      instrumentId: instrument.id,
      side: 'BUY',
      orderType: 'MARKET',
      quantity: 1,
      clientOrderId: newClientOrderId(),
    });

    const response = await post('/api/admin/trading/reconcile', admin.accessToken);
    expect(response.status).toBe(200);
    expect(response.body.data.ok).toBe(true);
    expect(response.body.data.problems).toEqual([]);
  });
});

describe('background jobs', () => {
  it('skips a pass while another instance holds the advisory lock', async () => {
    const instrument = await seedInstrument({ symbol: 'LOCK1', price: '100.0000' });
    void instrument;

    const outcome = await withAdvisoryLock(TRADING_LOCK_KEYS.matching, async () => {
      // runMatchingPass opens its OWN connection for the lock, so this call is
      // exactly what a second API instance would do.
      const inner = await runMatchingPass();
      expect(inner.skipped).toBe(true);
      return 'held';
    });

    expect(outcome).toMatchObject({ skipped: false, result: 'held' });
  });

  it('a failing order does not stop the others', async () => {
    const alice = await newUser('job-a');
    const bob = await newUser('job-b');
    const alpha = await seedInstrument({ symbol: 'JOBA', price: '100.0000' });
    const beta = await seedInstrument({ symbol: 'JOBB', price: '100.0000' });

    for (const [user, instrument] of [
      [alice, alpha],
      [bob, beta],
    ]) {
      await place(app, user.token, {
        instrumentId: instrument.id,
        side: 'BUY',
        orderType: 'LIMIT',
        quantity: 1,
        limitPrice: '95.0000',
        clientOrderId: newClientOrderId(),
      });
    }

    await setQuote(alpha.id, { price: '94.0000' });
    await setQuote(beta.id, { price: '94.0000' });

    // Fail only Alice's trade insert.
    await pool.query(
      `CREATE OR REPLACE FUNCTION test_fail_alice_trade() RETURNS trigger AS $$
       BEGIN RAISE EXCEPTION 'injected trade failure'; END;
       $$ LANGUAGE plpgsql`,
    );
    await pool.query(
      `CREATE TRIGGER test_fail_alice_trade BEFORE INSERT ON trades
         FOR EACH ROW WHEN (NEW.user_id = '${alice.user.id}'::uuid)
         EXECUTE FUNCTION test_fail_alice_trade()`,
    );

    try {
      const pass = await runMatchingPass();
      expect(pass).toMatchObject({ ordersSeen: 2, executed: 1, failed: 1 });

      const aliceOrders = await ordersFor(alice.user.id);
      const bobOrders = await ordersFor(bob.user.id);
      expect(aliceOrders[0].status).toBe('PENDING');
      expect(bobOrders[0].status).toBe('EXECUTED');

      // Alice's rolled-back order left no partial money movement.
      const aliceWallet = await walletFor(alice.user.id);
      expect(aliceWallet.reserved_balance).toBe(aliceOrders[0].reserved_amount);
      expect(await tradesFor(alice.user.id)).toHaveLength(0);
    } finally {
      await pool.query('DROP TRIGGER IF EXISTS test_fail_alice_trade ON trades');
      await pool.query('DROP FUNCTION IF EXISTS test_fail_alice_trade()');
    }
  });

  it('expires stale orders and reports counts', async () => {
    const user = await newUser('job-exp');
    const instrument = await seedInstrument({ symbol: 'JOBEXP', price: '100.0000' });

    await seedStalePendingBuyOrder({
      userId: user.user.id,
      instrumentId: instrument.id,
      amount: '250.0000',
    });

    const pass = await runExpiryPass();
    expect(pass).toMatchObject({ skipped: false, ordersSeen: 1, expired: 1, failed: 0 });
  });

  it('does not create a pending order with an expired validity window', async () => {
    const user = await newUser('job-valid');
    const instrument = await seedInstrument({ symbol: 'JOBVAL', price: '100.0000' });

    await place(app, user.token, {
      instrumentId: instrument.id,
      side: 'BUY',
      orderType: 'LIMIT',
      quantity: 1,
      limitPrice: '90.0000',
      clientOrderId: newClientOrderId(),
    });

    const [order] = await ordersFor(user.user.id);
    const placedAt = new Date(order.placed_at).getTime();
    const validUntil = new Date(order.valid_until).getTime();
    expect(validUntil - placedAt).toBe(7 * 24 * 60 * 60 * 1000);
  });

  it('respects a shorter configured expiry window', async () => {
    await setTradingConfig({ pendingOrderExpiryDays: 2 });
    const user = await newUser('job-valid2');
    const instrument = await seedInstrument({ symbol: 'JOBVA2', price: '100.0000' });

    await place(app, user.token, {
      instrumentId: instrument.id,
      side: 'BUY',
      orderType: 'LIMIT',
      quantity: 1,
      limitPrice: '90.0000',
      clientOrderId: newClientOrderId(),
    });

    const [order] = await ordersFor(user.user.id);
    expect(new Date(order.valid_until).getTime() - new Date(order.placed_at).getTime()).toBe(
      2 * 24 * 60 * 60 * 1000,
    );
  });
});
