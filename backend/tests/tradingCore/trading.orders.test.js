import { authHeaders } from './helpers/auth.js';
import request from 'supertest';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from './helpers/app.js';
import { setMarketStatusOverride } from '../../src/modules/trading-core/services/marketData/marketClock.service.js';
import {
  resetMarketDataProvider,
  setMarketDataProvider,
} from '../../src/modules/trading-core/services/marketData/providers/index.js';
import { createInstrument, createStubProvider } from './helpers/market.js';
import { registerUser, uniqueEmail } from './helpers/auth.js';
import { pool, resetDatabase } from './helpers/db.js';
import {
  entriesFor,
  holdingEntriesFor,
  holdingFor,
  marketOrder,
  newClientOrderId,
  ordersFor,
  outboxFor,
  place,
  preview,
  seedInstrument,
  seedStalePendingBuyOrder,
  seedStalePendingSellOrder,
  setQuote,
  setTradingConfig,
  tradesFor,
  walletFor,
} from './helpers/trading.js';

const app = buildApp();

beforeEach(async () => {
  await resetDatabase();
  setMarketStatusOverride('closed');
  resetMarketDataProvider();
});

afterEach(() => {
  setMarketStatusOverride(null);
  resetMarketDataProvider();
});

afterAll(async () => {
  // pool is shared for the whole run; never closed by a single file
});

async function newUser(prefix = 'orders') {
  const { user, accessToken } = await registerUser(app, { email: uniqueEmail(prefix) });
  return { user, token: accessToken };
}

/**
 * One shape for every business rejection: HTTP 201, a persisted REJECTED row,
 * and NOTHING else moving (no cash, no shares, no trade) plus one outbox event.
 */
async function expectRejected({ token, userId, body, code }) {
  const walletBefore = await walletFor(userId);
  const tradesBefore = await tradesFor(userId);
  const entriesBefore = await entriesFor(userId);
  const ordersBefore = await ordersFor(userId);

  const response = await place(app, token, body);
  expect(response.status).toBe(201);
  const { order } = response.body.data;
  expect(order.status).toBe('REJECTED');
  expect(order.statusReason).toBe(code);
  expect(order.statusMessage).toBeTruthy();
  expect(order.reservationState).toBe('NONE');
  expect(response.body.data.trade).toBeNull();

  const rows = await ordersFor(userId);
  expect(rows).toHaveLength(ordersBefore.length + 1);
  expect(rows.at(-1)).toMatchObject({ id: order.id, status: 'REJECTED', status_reason: code });

  const wallet = await walletFor(userId);
  expect(wallet.available_balance).toBe(walletBefore.available_balance);
  expect(wallet.reserved_balance).toBe(walletBefore.reserved_balance);
  expect(await tradesFor(userId)).toHaveLength(tradesBefore.length);
  expect(await entriesFor(userId)).toHaveLength(entriesBefore.length);

  const events = (await outboxFor(userId)).filter((event) => event.payload.orderId === order.id);
  expect(events.map((event) => event.event_type)).toEqual(['ORDER_REJECTED']);
  expect(events[0].payload.reason).toBe(code);

  return response;
}

describe('business rejections are recorded, not thrown', () => {
  it('rejects an inactive instrument (INSTRUMENT_NOT_TRADABLE)', async () => {
    const { user, token } = await newUser();
    const instrument = await createInstrument({ symbol: 'DEADCO', isActive: false });

    await expectRejected({
      token,
      userId: user.id,
      code: 'INSTRUMENT_NOT_TRADABLE',
      body: {
        instrumentId: instrument.id,
        side: 'BUY',
        orderType: 'MARKET',
        quantity: 1,
        clientOrderId: newClientOrderId(),
      },
    });
  });

  it('rejects an index (INSTRUMENT_NOT_TRADABLE)', async () => {
    const { user, token } = await newUser();
    const index = await createInstrument({ symbol: 'NIFTYX', instrumentType: 'index' });

    await expectRejected({
      token,
      userId: user.id,
      code: 'INSTRUMENT_NOT_TRADABLE',
      body: {
        instrumentId: index.id,
        side: 'BUY',
        orderType: 'MARKET',
        quantity: 1,
        clientOrderId: newClientOrderId(),
      },
    });
  });

  it('rejects a MARKET order when no quote can be fetched (PRICE_UNAVAILABLE)', async () => {
    const { user, token } = await newUser();
    const instrument = await seedInstrument({ symbol: 'NOQUOTE' });
    await pool.query('DELETE FROM market_quotes WHERE instrument_id = $1', [instrument.id]);

    const provider = createStubProvider();
    provider.getQuotes = async () => {
      throw new Error('provider down');
    };
    setMarketDataProvider(provider);

    await expectRejected({
      token,
      userId: user.id,
      code: 'PRICE_UNAVAILABLE',
      body: {
        instrumentId: instrument.id,
        side: 'BUY',
        orderType: 'MARKET',
        quantity: 1,
        clientOrderId: newClientOrderId(),
      },
    });
  });

  it('rejects a MARKET order on a stale quote but queues a LIMIT order', async () => {
    const { user, token } = await newUser();
    const instrument = await seedInstrument({ symbol: 'STALE', price: '100.0000' });
    await setQuote(instrument.id, {
      price: '100.0000',
      fetchedAt: new Date(Date.now() - 20 * 60 * 1000),
      providerTime: new Date(Date.now() - 20 * 60 * 1000),
    });

    const provider = createStubProvider();
    provider.getQuotes = async () => {
      throw new Error('provider down');
    };
    setMarketDataProvider(provider);

    await expectRejected({
      token,
      userId: user.id,
      code: 'PRICE_UNAVAILABLE',
      body: {
        instrumentId: instrument.id,
        side: 'BUY',
        orderType: 'MARKET',
        quantity: 1,
        clientOrderId: newClientOrderId(),
      },
    });

    const queued = await place(app, token, {
      instrumentId: instrument.id,
      side: 'BUY',
      orderType: 'LIMIT',
      quantity: 1,
      limitPrice: '100.0000',
      clientOrderId: newClientOrderId(),
    });
    expect(queued.body.data.order.status).toBe('PENDING');
  });

  it('enforces the price band (±20% accepted at the edge, beyond rejected)', async () => {
    const { user, token } = await newUser();
    const instrument = await seedInstrument({ symbol: 'BAND', price: '100.0000' });

    const atEdge = await place(app, token, {
      instrumentId: instrument.id,
      side: 'BUY',
      orderType: 'LIMIT',
      quantity: 1,
      limitPrice: '120.0000',
      clientOrderId: newClientOrderId(),
    });
    // The edge is accepted and, being a BUY limit above the quote, fills now.
    expect(atEdge.body.data.order.status).toBe('EXECUTED');

    await expectRejected({
      token,
      userId: user.id,
      code: 'PRICE_OUT_OF_RANGE',
      body: {
        instrumentId: instrument.id,
        side: 'BUY',
        orderType: 'LIMIT',
        quantity: 1,
        limitPrice: '120.0100',
        clientOrderId: newClientOrderId(),
      },
    });

    await expectRejected({
      token,
      userId: user.id,
      code: 'PRICE_OUT_OF_RANGE',
      body: {
        instrumentId: instrument.id,
        side: 'SELL',
        orderType: 'LIMIT',
        quantity: 1,
        limitPrice: '79.9900',
        clientOrderId: newClientOrderId(),
      },
    });
  });

  it('rejects an order above maxOrderValue', async () => {
    const { user, token } = await newUser();
    const instrument = await seedInstrument({ symbol: 'BIG', price: '1000.0000' });
    await setTradingConfig({ maxOrderValue: '50000.0000' });

    await expectRejected({
      token,
      userId: user.id,
      code: 'ORDER_VALUE_LIMIT',
      body: {
        instrumentId: instrument.id,
        side: 'BUY',
        orderType: 'MARKET',
        quantity: 51,
        clientOrderId: newClientOrderId(),
      },
    });
  });

  it('rejects when the pending-order cap is reached', async () => {
    const { user, token } = await newUser();
    const instrument = await seedInstrument({ symbol: 'CAP', price: '100.0000' });
    await setTradingConfig({ maxPendingOrdersPerUser: 2 });

    for (let index = 0; index < 2; index += 1) {
      const response = await place(app, token, {
        instrumentId: instrument.id,
        side: 'BUY',
        orderType: 'LIMIT',
        quantity: 1,
        limitPrice: '80.0000',
        clientOrderId: newClientOrderId(),
      });
      expect(response.body.data.order.status).toBe('PENDING');
    }

    await expectRejected({
      token,
      userId: user.id,
      code: 'TOO_MANY_PENDING_ORDERS',
      body: {
        instrumentId: instrument.id,
        side: 'BUY',
        orderType: 'LIMIT',
        quantity: 1,
        limitPrice: '80.0000',
        clientOrderId: newClientOrderId(),
      },
    });
  });

  it('rejects a sale whose proceeds do not cover the charges', async () => {
    const { user, token } = await newUser();
    const instrument = await seedInstrument({
      symbol: 'PENNY',
      price: '1.0000',
      previousClose: '1.0000',
    });

    // Buy one share so there is something to sell.
    await place(app, token, {
      instrumentId: instrument.id,
      side: 'BUY',
      orderType: 'MARKET',
      quantity: 1,
      clientOrderId: newClientOrderId(),
    });

    await expectRejected({
      token,
      userId: user.id,
      code: 'PROCEEDS_BELOW_CHARGES',
      body: {
        instrumentId: instrument.id,
        side: 'SELL',
        orderType: 'MARKET',
        quantity: 1,
        clientOrderId: newClientOrderId(),
      },
    });
  });

  it('rejects a BUY without enough cash', async () => {
    const { user, token } = await newUser();
    const instrument = await seedInstrument({ symbol: 'EXPENSIVE', price: '1000000.0000' });

    await expectRejected({
      token,
      userId: user.id,
      code: 'INSUFFICIENT_FUNDS',
      body: {
        instrumentId: instrument.id,
        side: 'BUY',
        orderType: 'MARKET',
        quantity: 2,
        clientOrderId: newClientOrderId(),
      },
    });
  });

  it('rejects a SELL of shares the user does not hold', async () => {
    const { user, token } = await newUser();
    const instrument = await seedInstrument({ symbol: 'NOHOLD', price: '100.0000' });

    await expectRejected({
      token,
      userId: user.id,
      code: 'INSUFFICIENT_SHARES',
      body: {
        instrumentId: instrument.id,
        side: 'SELL',
        orderType: 'MARKET',
        quantity: 1,
        clientOrderId: newClientOrderId(),
      },
    });
  });

  it('rejects a SELL of shares already reserved by a pending order', async () => {
    const { user, token } = await newUser();
    const instrument = await seedInstrument({ symbol: 'RESERVED', price: '100.0000' });

    await marketOrder(app, token, { instrumentId: instrument.id, side: 'BUY', quantity: 10 });

    const queued = await place(app, token, {
      instrumentId: instrument.id,
      side: 'SELL',
      orderType: 'LIMIT',
      quantity: 8,
      limitPrice: '120.0000',
      clientOrderId: newClientOrderId(),
    });
    expect(queued.body.data.order.status).toBe('PENDING');

    const holding = await holdingFor(user.id, instrument.id);
    expect(holding.quantity).toBe(10);
    expect(holding.reserved_quantity).toBe(8);

    await expectRejected({
      token,
      userId: user.id,
      code: 'INSUFFICIENT_SHARES',
      body: {
        instrumentId: instrument.id,
        side: 'SELL',
        orderType: 'MARKET',
        quantity: 3,
        clientOrderId: newClientOrderId(),
      },
    });
  });
});

describe('preview matches placement', () => {
  it('returns the same outcome for every case and writes nothing', async () => {
    const { user, token } = await newUser();
    const instrument = await seedInstrument({ symbol: 'PREVIEW', price: '100.0000' });

    const before = await ordersFor(user.id);

    const cases = [
      {
        body: { instrumentId: instrument.id, side: 'BUY', orderType: 'MARKET', quantity: 5 },
        outcome: 'EXECUTE_NOW',
      },
      {
        body: {
          instrumentId: instrument.id,
          side: 'BUY',
          orderType: 'LIMIT',
          quantity: 5,
          limitPrice: '80.0000',
        },
        outcome: 'PENDING',
      },
      {
        body: {
          instrumentId: instrument.id,
          side: 'BUY',
          orderType: 'LIMIT',
          quantity: 5,
          limitPrice: '200.0000',
        },
        outcome: 'REJECTED',
        code: 'PRICE_OUT_OF_RANGE',
      },
      {
        body: { instrumentId: instrument.id, side: 'SELL', orderType: 'MARKET', quantity: 5 },
        outcome: 'REJECTED',
        code: 'INSUFFICIENT_SHARES',
      },
    ];

    for (const testCase of cases) {
      const previewed = await preview(app, token, testCase.body);
      expect(previewed.status).toBe(200);
      expect(previewed.body.data.expectedOutcome).toBe(testCase.outcome);
      if (testCase.code) expect(previewed.body.data.rejectionCode).toBe(testCase.code);
      expect(previewed.body.data.canPlace).toBe(testCase.outcome !== 'REJECTED');
    }

    // Preview never writes.
    expect(await ordersFor(user.id)).toHaveLength(before.length);
    expect(await entriesFor(user.id)).toHaveLength(1);

    // The real placement agrees with the previewed outcome.
    const previewed = await preview(app, token, cases[0].body);
    const placed = await place(app, token, {
      ...cases[0].body,
      clientOrderId: newClientOrderId(),
    });
    expect(previewed.body.data.requiredFunds).toBe(placed.body.data.order.reservedAmount);
    expect(placed.body.data.order.status).toBe('EXECUTED');
  });

  it('reports funds, quantity and mode facts', async () => {
    const { token } = await newUser();
    const instrument = await seedInstrument({ symbol: 'FACTS', price: '100.0000' });

    const response = await preview(app, token, {
      instrumentId: instrument.id,
      side: 'BUY',
      orderType: 'MARKET',
      quantity: 10,
    });

    const data = response.body.data;
    expect(data).toMatchObject({
      canPlace: true,
      expectedOutcome: 'EXECUTE_NOW',
      tradingMode: 'PRACTICE',
      marketState: 'closed',
      quantity: 10,
      referencePrice: '100.0000',
      isStale: false,
    });
    expect(data.charges).toMatchObject({ turnover: '1000.0000' });
    expect(data.requiredFunds).toBe(data.charges.netPayable);
    expect(data.availableFunds).toBe('1000000.0000');
    expect(data.warnings.map((warning) => warning.code)).toContain('EXECUTING_WHILE_MARKET_CLOSED');
  });
});

describe('request validation and idempotency', () => {
  it('rejects malformed input with 400 and writes no order', async () => {
    const { user, token } = await newUser();
    const instrument = await seedInstrument({ symbol: 'VALID', price: '100.0000' });

    const cases = [
      {
        instrumentId: instrument.id,
        side: 'BUY',
        orderType: 'MARKET',
        quantity: 1.5,
        clientOrderId: newClientOrderId(),
      },
      {
        instrumentId: instrument.id,
        side: 'BUY',
        orderType: 'MARKET',
        quantity: '2.5',
        clientOrderId: newClientOrderId(),
      },
      {
        instrumentId: instrument.id,
        side: 'BUY',
        orderType: 'LIMIT',
        quantity: 1,
        limitPrice: 100,
        clientOrderId: newClientOrderId(),
      },
      {
        instrumentId: instrument.id,
        side: 'BUY',
        orderType: 'LIMIT',
        quantity: 1,
        clientOrderId: newClientOrderId(),
      },
      {
        instrumentId: instrument.id,
        side: 'BUY',
        orderType: 'MARKET',
        quantity: 1,
        limitPrice: '100.0000',
        clientOrderId: newClientOrderId(),
      },
      {
        instrumentId: instrument.id,
        side: 'BUY',
        orderType: 'MARKET',
        quantity: 0,
        clientOrderId: newClientOrderId(),
      },
      {
        instrumentId: instrument.id,
        side: 'BUY',
        orderType: 'MARKET',
        quantity: 1,
        clientOrderId: 'short',
      },
    ];

    for (const body of cases) {
      const response = await place(app, token, body);
      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
    }

    expect(await ordersFor(user.id)).toHaveLength(0);
  });

  it('replays the original order for the same clientOrderId and 409s on a different payload', async () => {
    const { user, token } = await newUser();
    const instrument = await seedInstrument({ symbol: 'IDEM', price: '100.0000' });

    const body = {
      instrumentId: instrument.id,
      side: 'BUY',
      orderType: 'MARKET',
      quantity: 3,
      clientOrderId: 'idem-0001',
    };

    const first = await place(app, token, body);
    expect(first.status).toBe(201);
    expect(first.body.data.replayed).toBe(false);

    const second = await place(app, token, body);
    expect(second.status).toBe(200);
    expect(second.body.data.replayed).toBe(true);
    expect(second.body.data.order.id).toBe(first.body.data.order.id);

    expect(await ordersFor(user.id)).toHaveLength(1);
    expect(await tradesFor(user.id)).toHaveLength(1);
    expect((await walletFor(user.id)).available_balance).toBe(
      (await entriesFor(user.id)).at(-1).available_after,
    );

    const conflicting = await place(app, token, { ...body, quantity: 4 });
    expect(conflicting.status).toBe(409);
    expect(conflicting.body.error.code).toBe('IDEMPOTENCY_KEY_REUSED');
  });

  it('never leaks another user’s order (404) and blocks cancelled/executed cancels (409)', async () => {
    const owner = await newUser('owner');
    const intruder = await newUser('intruder');
    const instrument = await seedInstrument({ symbol: 'IDOR', price: '100.0000' });

    const executed = await marketOrder(app, owner.token, {
      instrumentId: instrument.id,
      side: 'BUY',
      quantity: 1,
    });

    const stolen = await request(app)
      .get(`/api/orders/${executed.id}`)
      .set(authHeaders(intruder.token));
    expect(stolen.status).toBe(404);
    expect(stolen.body.error.code).toBe('ORDER_NOT_FOUND');

    const stealCancel = await request(app)
      .post(`/api/orders/${executed.id}/cancel`)
      .set(authHeaders(intruder.token));
    expect(stealCancel.status).toBe(404);

    const cancelExecuted = await request(app)
      .post(`/api/orders/${executed.id}/cancel`)
      .set(authHeaders(owner.token));
    expect(cancelExecuted.status).toBe(409);
    expect(cancelExecuted.body.error.code).toBe('ORDER_NOT_CANCELLABLE');

    const queued = await place(app, owner.token, {
      instrumentId: instrument.id,
      side: 'BUY',
      orderType: 'LIMIT',
      quantity: 1,
      limitPrice: '80.0000',
      clientOrderId: newClientOrderId(),
    });
    const orderId = queued.body.data.order.id;

    const firstCancel = await request(app)
      .post(`/api/orders/${orderId}/cancel`)
      .set(authHeaders(owner.token));
    expect(firstCancel.status).toBe(200);

    const secondCancel = await request(app)
      .post(`/api/orders/${orderId}/cancel`)
      .set(authHeaders(owner.token));
    expect(secondCancel.status).toBe(409);
  });

  it('returns an unknown instrument as 404 without a record', async () => {
    const { user, token } = await newUser();
    const response = await place(app, token, {
      instrumentId: '00000000-0000-4000-8000-000000000000',
      side: 'BUY',
      orderType: 'MARKET',
      quantity: 1,
      clientOrderId: newClientOrderId(),
    });

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('INSTRUMENT_NOT_FOUND');
    expect(await ordersFor(user.id)).toHaveLength(0);
  });
});

describe('cancellation and expiry release reservations', () => {
  it('expires a pending BUY and returns the reserved funds', async () => {
    const { user } = await newUser();
    const instrument = await seedInstrument({ symbol: 'EXPIRE', price: '100.0000' });

    const order = await seedStalePendingBuyOrder({
      userId: user.id,
      instrumentId: instrument.id,
      amount: '1000.0000',
    });

    let wallet = await walletFor(user.id);
    expect(wallet.reserved_balance).toBe('1000.0000');

    const { runExpiryPass } = await import('../../src/modules/trading-core/services/trading/matching.service.js');
    const pass = await runExpiryPass();
    expect(pass).toMatchObject({ skipped: false, ordersSeen: 1, expired: 1 });

    const rows = await ordersFor(user.id);
    expect(rows[0]).toMatchObject({
      id: order.id,
      status: 'CANCELLED',
      status_reason: 'EXPIRED',
      reservation_state: 'RELEASED',
    });

    wallet = await walletFor(user.id);
    expect(wallet.reserved_balance).toBe('0.0000');
    expect(wallet.available_balance).toBe('1000000.0000');

    const events = await outboxFor(user.id);
    expect(events.map((event) => event.event_type)).toContain('ORDER_CANCELLED');

    // Running again changes nothing.
    const again = await runExpiryPass();
    expect(again.ordersSeen).toBe(0);
  });

  it('expires a pending SELL and releases the reserved shares', async () => {
    const { user, token } = await newUser();
    const instrument = await seedInstrument({ symbol: 'EXPSEL', price: '100.0000' });

    await marketOrder(app, token, { instrumentId: instrument.id, side: 'BUY', quantity: 10 });

    // valid_until is immutable, so the aged order is created through the
    // fixture that reserves its shares with a past validity window.
    await seedStalePendingSellOrder({
      userId: user.id,
      instrumentId: instrument.id,
      quantity: 4,
    });

    let holding = await holdingFor(user.id, instrument.id);
    expect(holding.quantity).toBe(10);
    expect(holding.reserved_quantity).toBe(4);

    const { runExpiryPass } = await import('../../src/modules/trading-core/services/trading/matching.service.js');
    const pass = await runExpiryPass();
    expect(pass.expired).toBe(1);

    holding = await holdingFor(user.id, instrument.id);
    expect(holding.quantity).toBe(10);
    expect(holding.reserved_quantity).toBe(0);

    const entries = await holdingEntriesFor(user.id);
    expect(entries.map((entry) => entry.entry_type)).toEqual([
      'BUY_FILL',
      'SELL_RESERVE',
      'SELL_RELEASE',
    ]);
  });
});

describe('deactivated users cannot trade', () => {
  it('blocks a deactivated account', async () => {
    const { user, token } = await newUser('deactivated');
    const instrument = await seedInstrument({ symbol: 'BANNED', price: '100.0000' });

    // Deactivation is a HOST concern: the module never writes host identity.
    await pool.query('UPDATE public."User" SET "isActive" = false WHERE id = $1', [user.id]);

    const response = await place(app, token, {
      instrumentId: instrument.id,
      side: 'BUY',
      orderType: 'MARKET',
      quantity: 1,
      clientOrderId: newClientOrderId(),
    });

    expect([401, 403]).toContain(response.status);
    expect(await ordersFor(user.id)).toHaveLength(0);
  });
});
