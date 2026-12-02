import { authHeaders } from './helpers/auth.js';
import request from 'supertest';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from './helpers/app.js';
import { reconcileTrading } from '../../src/modules/trading-core/services/trading/tradingReconciliation.service.js';
import { setMarketStatusOverride } from '../../src/modules/trading-core/services/marketData/marketClock.service.js';
import { registerUser, uniqueEmail } from './helpers/auth.js';
import { pool, resetDatabase } from './helpers/db.js';
import {
  marketOrder,
  newClientOrderId,
  place,
  seedInstrument,
  seedStalePendingBuyOrder,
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

async function newUser(prefix) {
  const { user, accessToken } = await registerUser(app, { email: uniqueEmail(prefix) });
  return { user, token: accessToken };
}

const types = (result) => result.problems.map((problem) => problem.type);

/**
 * A busy but valid history: two users, buys, a partial sale, a full round trip,
 * a cancelled limit order, a business rejection and an expired reservation.
 */
async function mixedScenario() {
  const alice = await newUser('recon-alice');
  const bob = await newUser('recon-bob');
  const acme = await seedInstrument({ symbol: 'RACME', price: '100.0000', sector: 'Technology' });
  const bolt = await seedInstrument({ symbol: 'RBOLT', price: '50.0000', sector: 'Energy' });

  await marketOrder(app, alice.token, { instrumentId: acme.id, side: 'BUY', quantity: 10 });
  await setQuote(acme.id, { price: '110.0000' });
  await marketOrder(app, alice.token, { instrumentId: acme.id, side: 'SELL', quantity: 4 });

  const cancelled = await place(app, alice.token, {
    instrumentId: acme.id,
    side: 'BUY',
    orderType: 'LIMIT',
    quantity: 2,
    limitPrice: '90.0000',
    clientOrderId: newClientOrderId('recon-cancel'),
  });
  // Cancelled through the API so the reserve is released the real way.
  const cancelResponse = await request(app)
    .post(`/api/orders/${cancelled.body.data.order.id}/cancel`)
    .set(authHeaders(alice.token));
  expect(cancelResponse.status).toBe(200);

  await place(app, alice.token, {
    instrumentId: acme.id,
    side: 'BUY',
    orderType: 'MARKET',
    quantity: 1_000_000,
    clientOrderId: newClientOrderId('recon-reject'),
  });

  await seedStalePendingBuyOrder({
    userId: alice.user.id,
    instrumentId: bolt.id,
    amount: '500.0000',
  });

  await marketOrder(app, bob.token, { instrumentId: bolt.id, side: 'BUY', quantity: 5 });
  await setQuote(bolt.id, { price: '60.0000' });
  await marketOrder(app, bob.token, { instrumentId: bolt.id, side: 'SELL', quantity: 5 });

  return { alice, bob, acme, bolt };
}

async function withWalletTriggersDisabled(fn) {
  await pool.query('ALTER TABLE wallet_transactions DISABLE TRIGGER USER');
  try {
    return await fn();
  } finally {
    await pool.query('ALTER TABLE wallet_transactions ENABLE TRIGGER USER');
  }
}

describe('reconciliation', () => {
  it('passes on a mixed history', async () => {
    await mixedScenario();

    const result = await reconcileTrading();
    expect(result.problems).toEqual([]);
    expect(result.ok).toBe(true);
    expect(result.walletOk).toBe(true);
    expect(result.checked.trades).toBe(4);
    expect(result.checked.orders).toBe(7);
  });

  it('detects (1) a holding that disagrees with its ledger', async () => {
    await mixedScenario();

    await pool.query('UPDATE holdings SET quantity = quantity + 1 WHERE quantity > 0');
    const result = await reconcileTrading();
    expect(result.ok).toBe(false);
    expect(types(result)).toContain('HOLDING_SUM_MISMATCH');
  });

  it('detects (1b) a broken holding ledger chain', async () => {
    await mixedScenario();

    await pool.query('ALTER TABLE holding_transactions DISABLE TRIGGER USER');
    try {
      await pool.query(
        `UPDATE holding_transactions SET invested_after = invested_after + 1
          WHERE id = (SELECT id FROM holding_transactions ORDER BY created_at LIMIT 1)`,
      );
    } finally {
      await pool.query('ALTER TABLE holding_transactions ENABLE TRIGGER USER');
    }

    const result = await reconcileTrading();
    expect(types(result)).toContain('HOLDING_CHAIN_BROKEN');
  });

  it('detects (2) wallet reserved funds that do not match live BUY reservations', async () => {
    await mixedScenario();

    await pool.query('UPDATE wallets SET reserved_balance = reserved_balance + 1');
    const result = await reconcileTrading();
    expect(types(result)).toContain('WALLET_RESERVATION_MISMATCH');
  });

  it('detects (3) holding reserved shares that do not match live SELL reservations', async () => {
    await mixedScenario();

    await pool.query(
      'UPDATE holdings SET quantity = quantity + 1, reserved_quantity = reserved_quantity + 1 WHERE quantity > 0',
    );
    const result = await reconcileTrading();
    expect(types(result)).toContain('HOLDING_RESERVATION_MISMATCH');
  });

  it('detects (4) an EXECUTED order without a trade', async () => {
    const { alice, acme } = await mixedScenario();

    const { rows } = await pool.query(
      "SELECT id FROM orders WHERE user_id = $1 AND status = 'PENDING' LIMIT 1",
      [alice.user.id],
    );
    expect(rows).toHaveLength(1);
    await pool.query(
      `UPDATE orders SET status = 'EXECUTED', reservation_state = 'CONSUMED',
              executed_at = now()
        WHERE id = $1`,
      [rows[0].id],
    );

    const result = await reconcileTrading();
    expect(types(result)).toContain('EXECUTION_MISMATCH');
    void acme;
  });

  it('detects (5) a trade whose wallet entry moves a different amount', async () => {
    const { bob } = await mixedScenario();
    const [sell] = (await tradesFor(bob.user.id)).filter((trade) => trade.side === 'SELL');

    await withWalletTriggersDisabled(() =>
      pool.query(
        'UPDATE wallet_transactions SET available_delta = available_delta + 1 WHERE id = $1',
        [sell.wallet_entry_id],
      ),
    );

    const result = await reconcileTrading();
    expect(types(result)).toContain('TRADE_WALLET_MISMATCH');
  });

  it('detects (6) an invested basis that disagrees with the trades', async () => {
    await mixedScenario();

    await pool.query(
      'UPDATE holdings SET invested_amount = invested_amount + 1 WHERE quantity > 0',
    );
    const result = await reconcileTrading();
    expect(types(result)).toContain('INVESTED_BASIS_MISMATCH');
  });

  it('detects (7) a position P&L that disagrees with its trades', async () => {
    await mixedScenario();

    await pool.query("UPDATE positions SET realized_pnl = realized_pnl + 1 WHERE status = 'OPEN'");
    const result = await reconcileTrading();
    expect(types(result)).toContain('POSITION_PNL_MISMATCH');
  });

  it('detects (8) a closed round trip whose wallet delta differs from its net P&L', async () => {
    const { bob } = await mixedScenario();
    const [sell] = (await tradesFor(bob.user.id)).filter((trade) => trade.side === 'SELL');

    await withWalletTriggersDisabled(() =>
      pool.query(
        'UPDATE wallet_transactions SET available_delta = available_delta + 5 WHERE id = $1',
        [sell.wallet_entry_id],
      ),
    );

    const result = await reconcileTrading();
    expect(types(result)).toContain('CLOSED_PNL_WALLET_MISMATCH');
  });

  it('(9) cannot produce a reservation/status mismatch at all', async () => {
    const { alice } = await mixedScenario();
    const { rows } = await pool.query(
      "SELECT id FROM orders WHERE user_id = $1 AND status = 'PENDING' LIMIT 1",
      [alice.user.id],
    );

    // The CHECK + trigger make the state unreachable, so the reconciliation
    // check can only ever be a defence-in-depth assertion.
    await expect(
      pool.query("UPDATE orders SET reservation_state = 'NONE' WHERE id = $1", [rows[0].id]),
    ).rejects.toMatchObject({ code: expect.stringMatching(/23001|23514/) });

    const result = await reconcileTrading();
    expect(types(result)).not.toContain('RESERVATION_STATE_MISMATCH');
  });

  it('includes the wallet reconciliation and reports its problems too', async () => {
    const { alice } = await mixedScenario();
    const wallet = await walletFor(alice.user.id);

    await withWalletTriggersDisabled(() =>
      pool.query(
        'UPDATE wallet_transactions SET available_after = available_after + 1 WHERE wallet_id = $1',
        [wallet.id],
      ),
    );

    const result = await reconcileTrading();
    expect(result.walletOk).toBe(false);
    expect(types(result).some((type) => type.startsWith('WALLET_'))).toBe(true);
  });
});
