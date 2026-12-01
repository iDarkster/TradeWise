import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from './helpers/app.js';
import { setMarketStatusOverride } from '../../src/modules/trading-core/services/marketData/marketClock.service.js';
import { registerUser, uniqueEmail } from './helpers/auth.js';
import { pool, resetDatabase } from './helpers/db.js';
import {
  entriesFor,
  holdingEntriesFor,
  holdingFor,
  newClientOrderId,
  ordersFor,
  outboxFor,
  place,
  seedInstrument,
  tradesFor,
  walletFor,
} from './helpers/trading.js';

/**
 * Atomicity is proved with REAL database failures, not mocks: a temporary
 * trigger raises inside the transaction at a chosen point (after the wallet
 * settle, and after the holding update). Everything the placement wrote must
 * roll back together.
 */
const app = buildApp();

const TRIGGERS = [];

async function injectFailureOn(table, name, userId) {
  await pool.query(
    `CREATE OR REPLACE FUNCTION ${name}() RETURNS trigger AS $$
     BEGIN
       RAISE EXCEPTION 'injected failure for test';
     END;
     $$ LANGUAGE plpgsql`,
  );
  await pool.query(
    `CREATE TRIGGER ${name}
       BEFORE INSERT ON ${table}
       FOR EACH ROW
       WHEN (NEW.user_id = '${userId}'::uuid)
       EXECUTE FUNCTION ${name}()`,
  );
  TRIGGERS.push({ table, name });
}

async function removeInjectedFailures() {
  while (TRIGGERS.length > 0) {
    const { table, name } = TRIGGERS.pop();
    await pool.query(`DROP TRIGGER IF EXISTS ${name} ON ${table}`);
    await pool.query(`DROP FUNCTION IF EXISTS ${name}()`);
  }
}

beforeEach(async () => {
  await resetDatabase();
  setMarketStatusOverride('closed');
});

afterEach(async () => {
  await removeInjectedFailures();
  setMarketStatusOverride(null);
});

afterAll(async () => {
  // pool is shared for the whole run; never closed by a single file
});

async function newUser(prefix = 'atomic') {
  const { user, accessToken } = await registerUser(app, { email: uniqueEmail(prefix) });
  return { user, token: accessToken };
}

async function snapshot(userId, instrumentId) {
  const [wallet, holding, orders, trades, entries, holdingLedger, outbox] = await Promise.all([
    walletFor(userId),
    holdingFor(userId, instrumentId),
    ordersFor(userId),
    tradesFor(userId),
    entriesFor(userId),
    holdingEntriesFor(userId),
    outboxFor(userId),
  ]);

  return {
    available: wallet.available_balance,
    reserved: wallet.reserved_balance,
    holding,
    orders: orders.length,
    trades: trades.length,
    entries: entries.length,
    holdingEntries: holdingLedger.length,
    outbox: outbox.length,
  };
}

describe('a failure inside the placement transaction rolls everything back', () => {
  it('rolls back after the wallet settle but before the holding update', async () => {
    const { user, token } = await newUser();
    const instrument = await seedInstrument({ symbol: 'ATOM1', price: '100.0000' });

    const before = await snapshot(user.id, instrument.id);
    // The holding ledger insert happens AFTER the wallet settle and the
    // holdings UPDATE, so failing here covers both earlier steps.
    await injectFailureOn('holding_transactions', 'test_fail_holding_ledger', user.id);

    const response = await place(app, token, {
      instrumentId: instrument.id,
      side: 'BUY',
      orderType: 'MARKET',
      quantity: 5,
      clientOrderId: newClientOrderId('atomic-1'),
    });

    expect(response.status).toBe(500);

    const after = await snapshot(user.id, instrument.id);
    expect(after).toEqual(before);
    expect(after.available).toBe('1000000.0000');
    expect(after.reserved).toBe('0.0000');
    expect(after.orders).toBe(0);
    expect(after.trades).toBe(0);
    expect(after.holding).toBeNull();
  });

  it('rolls back after the holding update but before the trade insert', async () => {
    const { user, token } = await newUser();
    const instrument = await seedInstrument({ symbol: 'ATOM2', price: '100.0000' });

    const before = await snapshot(user.id, instrument.id);
    await injectFailureOn('trades', 'test_fail_trade_insert', user.id);

    const response = await place(app, token, {
      instrumentId: instrument.id,
      side: 'BUY',
      orderType: 'MARKET',
      quantity: 5,
      clientOrderId: newClientOrderId('atomic-2'),
    });

    expect(response.status).toBe(500);

    const after = await snapshot(user.id, instrument.id);
    expect(after).toEqual(before);
    expect(after.holding).toBeNull();
    expect(after.entries).toBe(1); // only INITIAL_CREDIT
    expect(after.holdingEntries).toBe(0);
    expect(after.outbox).toBe(0);
  });

  it('rolls back a SELL after the wallet credit but before the trade insert', async () => {
    const { user, token } = await newUser();
    const instrument = await seedInstrument({ symbol: 'ATOM3', price: '100.0000' });

    const buy = await place(app, token, {
      instrumentId: instrument.id,
      side: 'BUY',
      orderType: 'MARKET',
      quantity: 5,
      clientOrderId: newClientOrderId('atomic-3-buy'),
    });
    expect(buy.status).toBe(201);

    const before = await snapshot(user.id, instrument.id);
    await injectFailureOn('trades', 'test_fail_trade_sell', user.id);

    const response = await place(app, token, {
      instrumentId: instrument.id,
      side: 'SELL',
      orderType: 'MARKET',
      quantity: 5,
      clientOrderId: newClientOrderId('atomic-3-sell'),
    });

    expect(response.status).toBe(500);

    const after = await snapshot(user.id, instrument.id);
    expect(after).toEqual(before);
    expect(after.holding.quantity).toBe(5);
    expect(after.holding.reserved_quantity).toBe(0);
  });
});
