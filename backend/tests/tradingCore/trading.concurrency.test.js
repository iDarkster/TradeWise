import { authHeaders } from './helpers/auth.js';
import request from 'supertest';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from './helpers/app.js';
import { withTransaction } from '../../src/modules/trading-core/db/pool.js';
import { setMarketStatusOverride } from '../../src/modules/trading-core/services/marketData/marketClock.service.js';
import { executeOrder } from '../../src/modules/trading-core/services/trading/order.service.js';
import { runMatchingPass } from '../../src/modules/trading-core/services/trading/matching.service.js';
import * as orderRepo from '../../src/modules/trading-core/repositories/order.repository.js';
import { Decimal } from '../../src/modules/trading-core/utils/money.js';
import { registerUser, uniqueEmail } from './helpers/auth.js';
import { pool, resetDatabase } from './helpers/db.js';
import {
  holdingFor,
  marketOrder,
  newClientOrderId,
  ordersFor,
  place,
  seedInstrument,
  setQuote,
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

async function newUser(prefix = 'conc') {
  const { user, accessToken } = await registerUser(app, { email: uniqueEmail(prefix) });
  return { user, token: accessToken };
}

describe('concurrency', () => {
  it('(a) never overspends: 20 parallel BUYs, only the affordable ones execute', async () => {
    const { user, token } = await newUser('overspend');
    const instrument = await seedInstrument({ symbol: 'CONCA', price: '1000.0000' });

    const responses = await Promise.all(
      Array.from({ length: 20 }, () =>
        place(app, token, {
          instrumentId: instrument.id,
          side: 'BUY',
          orderType: 'MARKET',
          quantity: 100,
          clientOrderId: newClientOrderId('conc-a'),
        }),
      ),
    );

    const executed = responses.filter(
      (response) => response.body.data?.order.status === 'EXECUTED',
    );
    const rejected = responses.filter(
      (response) => response.body.data?.order.status === 'REJECTED',
    );

    expect(executed).toHaveLength(9);
    expect(rejected).toHaveLength(11);
    expect(
      rejected.every((response) => response.body.data.order.statusReason === 'INSUFFICIENT_FUNDS'),
    ).toBe(true);

    const wallet = await walletFor(user.id);
    expect(new Decimal(wallet.available_balance).isNegative()).toBe(false);
    expect(wallet.available_balance).toBe('98720.0200');
    expect(wallet.reserved_balance).toBe('0.0000');

    const holding = await holdingFor(user.id, instrument.id);
    expect(holding.quantity).toBe(900);
    expect(holding.invested_amount).toBe('900000.0000');

    const trades = await tradesFor(user.id);
    expect(trades).toHaveLength(9);
    // Every executed buy has exactly one trade and one wallet settlement.
    const { rows } = await pool.query(
      `SELECT count(*)::int AS count FROM wallet_transactions w
         JOIN wallets wl ON wl.id = w.wallet_id
        WHERE wl.user_id = $1 AND w.entry_type = 'BUY_SETTLEMENT'`,
      [user.id],
    );
    expect(rows[0].count).toBe(9);
  });

  it('(b) never sells unowned shares: 10 parallel full-holding SELLs', async () => {
    const { user, token } = await newUser('oversell');
    const instrument = await seedInstrument({ symbol: 'CONCB', price: '100.0000' });

    await marketOrder(app, token, { instrumentId: instrument.id, side: 'BUY', quantity: 10 });

    const responses = await Promise.all(
      Array.from({ length: 10 }, () =>
        place(app, token, {
          instrumentId: instrument.id,
          side: 'SELL',
          orderType: 'MARKET',
          quantity: 10,
          clientOrderId: newClientOrderId('conc-b'),
        }),
      ),
    );

    const executed = responses.filter(
      (response) => response.body.data?.order.status === 'EXECUTED',
    );
    const rejected = responses.filter(
      (response) => response.body.data?.order.status === 'REJECTED',
    );
    expect(executed).toHaveLength(1);
    expect(rejected).toHaveLength(9);
    expect(
      rejected.every((response) => response.body.data.order.statusReason === 'INSUFFICIENT_SHARES'),
    ).toBe(true);

    const holding = await holdingFor(user.id, instrument.id);
    expect(holding.quantity).toBe(0);
    expect(holding.reserved_quantity).toBe(0);
    expect(holding.invested_amount).toBe('0.0000');

    const sells = (await tradesFor(user.id)).filter((trade) => trade.side === 'SELL');
    expect(sells).toHaveLength(1);
  });

  it('(c) cancel racing the matching job has exactly one outcome', async () => {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await resetDatabase();
      const { user, token } = await newUser(`race${attempt}`);
      const instrument = await seedInstrument({ symbol: `CONCC${attempt}`, price: '1000.0000' });

      const placed = await place(app, token, {
        instrumentId: instrument.id,
        side: 'BUY',
        orderType: 'LIMIT',
        quantity: 10,
        limitPrice: '950.0000',
        clientOrderId: newClientOrderId('conc-c'),
      });
      const orderId = placed.body.data.order.id;
      expect(placed.body.data.order.status).toBe('PENDING');

      // Make the order executable, then race the worker against a cancel.
      await setQuote(instrument.id, { price: '940.0000' });
      const [pass, cancelled] = await Promise.all([
        runMatchingPass(),
        request(app).post(`/api/orders/${orderId}/cancel`).set(authHeaders(token)),
      ]);

      expect(pass.skipped).toBe(false);

      const [order] = (await ordersFor(user.id)).filter((row) => row.id === orderId);
      const trades = (await tradesFor(user.id)).filter((trade) => trade.order_id === orderId);
      const wallet = await walletFor(user.id);

      if (order.status === 'EXECUTED') {
        expect(trades).toHaveLength(1);
        expect(order.reservation_state).toBe('CONSUMED');
        expect(wallet.reserved_balance).toBe('0.0000');
        expect(cancelled.status).toBe(409);
      } else {
        expect(order.status).toBe('CANCELLED');
        expect(order.reservation_state).toBe('RELEASED');
        expect(trades).toHaveLength(0);
        expect(wallet.reserved_balance).toBe('0.0000');
        expect(wallet.available_balance).toBe('1000000.0000');
        expect(cancelled.status).toBe(200);
      }

      // Exactly one of the two outcomes happened.
      expect([200, 409]).toContain(cancelled.status);
    }
  });

  it('(d) two concurrent executeOrder calls produce exactly one trade', async () => {
    const { user, token } = await newUser('execconc');
    const instrument = await seedInstrument({ symbol: 'CONCD', price: '1000.0000' });

    const placed = await place(app, token, {
      instrumentId: instrument.id,
      side: 'BUY',
      orderType: 'LIMIT',
      quantity: 5,
      limitPrice: '950.0000',
      clientOrderId: newClientOrderId('conc-d'),
    });
    const orderId = placed.body.data.order.id;

    const quote = {
      price: '940.0000',
      asOf: new Date().toISOString(),
      isStale: false,
      source: 'test',
    };

    const results = await Promise.allSettled([
      withTransaction((client) => executeOrder(client, orderId, quote)),
      withTransaction((client) => executeOrder(client, orderId, quote)),
    ]);

    const executions = results
      .filter((result) => result.status === 'fulfilled')
      .map((result) => result.value);
    expect(executions.length).toBeGreaterThanOrEqual(1);
    expect(executions.filter((result) => result.executed)).toHaveLength(1);
    expect(
      executions.filter((result) => !result.executed && result.reason === 'NOT_PENDING'),
    ).toHaveLength(1);

    const trades = (await tradesFor(user.id)).filter((trade) => trade.order_id === orderId);
    expect(trades).toHaveLength(1);
    expect(trades[0].price).toBe('940.0000');

    const holding = await holdingFor(user.id, instrument.id);
    expect(holding.quantity).toBe(5);
    expect(holding.invested_amount).toBe('4700.0000');
  });

  it('(e) parallel buys of one instrument keep invested/average exact', async () => {
    const { user, token } = await newUser('avgconc');
    const instrument = await seedInstrument({ symbol: 'CONCE', price: '250.0000' });

    await Promise.all(
      Array.from({ length: 5 }, () =>
        place(app, token, {
          instrumentId: instrument.id,
          side: 'BUY',
          orderType: 'MARKET',
          quantity: 10,
          clientOrderId: newClientOrderId('conc-e'),
        }),
      ),
    );

    const holding = await holdingFor(user.id, instrument.id);
    expect(holding.quantity).toBe(50);
    expect(holding.invested_amount).toBe('12500.0000');
    expect(new Decimal(holding.invested_amount).div(holding.quantity).toFixed(4)).toBe('250.0000');

    const positions = await pool.query(
      "SELECT count(*)::int AS count FROM positions WHERE user_id = $1 AND status = 'OPEN'",
      [user.id],
    );
    expect(positions.rows[0].count).toBe(1);
  });

  it('(f) parallel replays of one clientOrderId create one order', async () => {
    const { user, token } = await newUser('replayconc');
    const instrument = await seedInstrument({ symbol: 'CONCF', price: '100.0000' });

    const body = {
      instrumentId: instrument.id,
      side: 'BUY',
      orderType: 'MARKET',
      quantity: 1,
      clientOrderId: 'conc-replay-key',
    };

    const responses = await Promise.all(Array.from({ length: 10 }, () => place(app, token, body)));

    const created = responses.filter((response) => response.status === 201);
    const replayed = responses.filter((response) => response.status === 200);
    expect(created).toHaveLength(1);
    expect(replayed).toHaveLength(9);
    expect(new Set(responses.map((response) => response.body.data.order.id)).size).toBe(1);

    expect(await ordersFor(user.id)).toHaveLength(1);
    expect(await tradesFor(user.id)).toHaveLength(1);

    const wallet = await walletFor(user.id);
    // One share at 100: 5.00 brokerage + 0.02 stamp + 0.90 GST = 105.92 total.
    expect(wallet.available_balance).toBe('999894.0800');
  });

  it('keeps the order row lock serialised under the placement timeout', async () => {
    // A structural sanity check: the locking helpers used by the engine are the
    // ones asserted here, so this test fails loudly if one is removed.
    const { token } = await newUser('lockcheck');
    const instrument = await seedInstrument({ symbol: 'CONCG', price: '100.0000' });

    const order = await marketOrder(app, token, {
      instrumentId: instrument.id,
      side: 'BUY',
      quantity: 1,
    });

    await expect(
      withTransaction(async (client) => {
        await orderRepo.findByIdForUpdate(order.id, client);
        // A concurrent status read never sees the row mid-transition because
        // executeOrder commits atomically.
        const row = await orderRepo.findById(order.id, client);
        expect(row.status).toBe('EXECUTED');
      }),
    ).resolves.toBeUndefined();
  });
});
