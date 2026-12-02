import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from './helpers/app.js';
import { setMarketStatusOverride } from '../../src/modules/trading-core/services/marketData/marketClock.service.js';
import { registerUser, uniqueEmail } from './helpers/auth.js';
import { pool, resetDatabase } from './helpers/db.js';
import {
  marketOrder,
  newClientOrderId,
  place,
  seedInstrument,
  setQuote,
  tradesFor,
  walletFor,
} from './helpers/trading.js';

/**
 * Database-level guarantees. These tests bypass the services entirely and try
 * to corrupt the schema directly; every attempt must be refused by Postgres.
 */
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

async function setup(prefix = 'db') {
  const { user, accessToken } = await registerUser(app, { email: uniqueEmail(prefix) });
  const instrument = await seedInstrument({
    symbol: `DB${prefix.toUpperCase().slice(0, 4)}`,
    price: '100.0000',
  });
  return { userId: user.id, token: accessToken, instrument };
}

async function pendingBuy(userId, token, instrumentId, limitPrice = '80.0000') {
  const response = await place(app, token, {
    instrumentId,
    side: 'BUY',
    orderType: 'LIMIT',
    quantity: 1,
    limitPrice,
    clientOrderId: newClientOrderId('db-pending'),
  });
  return response.body.data.order;
}

const expectSqlState = async (promise, state) => {
  await expect(promise).rejects.toMatchObject({ code: state });
};

describe('order state machine and immutability', () => {
  it('refuses illegal transitions, term edits and deletes', async () => {
    const { userId, token, instrument } = await setup('sm');
    const pending = await pendingBuy(userId, token, instrument.id);

    // Only PENDING -> terminal. A pending order may not "re-become" pending with
    // a reason attached.
    await expectSqlState(
      pool.query(`UPDATE orders SET status_reason = 'SOMETHING' WHERE id = $1`, [pending.id]),
      '23001',
    );

    // Terminal orders are frozen.
    const executed = await marketOrder(app, token, {
      instrumentId: instrument.id,
      side: 'BUY',
      quantity: 1,
    });
    await expectSqlState(
      pool.query(`UPDATE orders SET status = 'CANCELLED', cancelled_at = now() WHERE id = $1`, [
        executed.id,
      ]),
      '23001',
    );

    // Terms are immutable even while pending.
    const immutable = [
      ['quantity', '2'],
      ['limit_price', '81.0000'],
      ['reserved_amount', '1.0000'],
      ['client_order_id', 'something-else'],
      ['valid_until', '2030-01-01T00:00:00Z'],
    ];
    for (const [column, value] of immutable) {
      await expectSqlState(
        pool.query(`UPDATE orders SET ${column} = $2 WHERE id = $1`, [pending.id, value]),
        '23001',
      );
    }

    await expectSqlState(pool.query('DELETE FROM orders WHERE id = $1', [pending.id]), '23001');
  });

  it('enforces status/timestamp and reservation consistency with CHECKs', async () => {
    const { userId, token, instrument } = await setup('chk');
    const pending = await pendingBuy(userId, token, instrument.id);

    await expectSqlState(
      pool.query(`UPDATE orders SET status = 'EXECUTED' WHERE id = $1`, [pending.id]),
      '23514',
    );

    await expectSqlState(
      pool.query(
        `INSERT INTO orders (user_id, instrument_id, side, order_type, quantity, status,
                             reservation_state, client_order_id, placed_at, valid_until)
         VALUES ($1, $2, 'BUY', 'LIMIT', 1, 'PENDING', 'NONE', 'bad-order-1', now(), now() + interval '1 day')`,
        [userId, instrument.id],
      ),
      '23514',
    );
  });
});

describe('append-only tables', () => {
  it('refuses UPDATE, DELETE and TRUNCATE on trades and the holding ledger', async () => {
    const { userId, token, instrument } = await setup('append');
    await marketOrder(app, token, { instrumentId: instrument.id, side: 'BUY', quantity: 2 });

    await expectSqlState(pool.query('UPDATE trades SET price = 1'), '23001');
    await expectSqlState(pool.query('DELETE FROM trades'), '23001');
    await expectSqlState(pool.query('TRUNCATE trades'), '23001');

    await expectSqlState(pool.query('UPDATE holding_transactions SET quantity_delta = 0'), '23001');
    await expectSqlState(pool.query('DELETE FROM holding_transactions'), '23001');
    // The truncate trigger fires here as well, but Postgres refuses the
    // statement even earlier because trades reference this table; both are
    // refusals, so accept either code and keep the row-level proof above.
    await expect(pool.query('TRUNCATE holding_transactions')).rejects.toMatchObject({
      code: expect.stringMatching(/23001|0A000/),
    });

    void userId;
  });

  it('never deletes holdings rows', async () => {
    const { userId, token, instrument } = await setup('hdel');
    await marketOrder(app, token, { instrumentId: instrument.id, side: 'BUY', quantity: 1 });

    await expectSqlState(pool.query('DELETE FROM holdings WHERE user_id = $1', [userId]), '23001');
    await expect(pool.query('TRUNCATE holdings')).rejects.toMatchObject({
      code: expect.stringMatching(/23001|0A000/),
    });
  });
});

describe('holding and position constraints', () => {
  it('refuses negative or inconsistent holdings values', async () => {
    const { userId, token, instrument } = await setup('hchk');
    await marketOrder(app, token, { instrumentId: instrument.id, side: 'BUY', quantity: 5 });

    await expectSqlState(
      pool.query('UPDATE holdings SET reserved_quantity = quantity + 1 WHERE user_id = $1', [
        userId,
      ]),
      '23514',
    );
    await expectSqlState(
      pool.query('UPDATE holdings SET invested_amount = -1 WHERE user_id = $1', [userId]),
      '23514',
    );
    await expectSqlState(
      pool.query(
        `UPDATE holdings SET quantity = 0, invested_amount = 1, buy_charges_basis = 1 WHERE user_id = $1`,
        [userId],
      ),
      '23514',
    );
  });

  it('allows only one OPEN position per user and instrument', async () => {
    const { userId, token, instrument } = await setup('posuniq');
    await marketOrder(app, token, { instrumentId: instrument.id, side: 'BUY', quantity: 1 });

    await expectSqlState(
      pool.query(
        `INSERT INTO positions (user_id, instrument_id, status, opened_at)
         VALUES ($1, $2, 'OPEN', now())`,
        [userId, instrument.id],
      ),
      '23505',
    );
  });

  it('freezes a CLOSED position', async () => {
    const { userId, token, instrument } = await setup('posfreeze');
    await marketOrder(app, token, { instrumentId: instrument.id, side: 'BUY', quantity: 2 });
    await setQuote(instrument.id, { price: '120.0000' });
    await marketOrder(app, token, { instrumentId: instrument.id, side: 'SELL', quantity: 2 });

    const { rows } = await pool.query("SELECT id FROM positions WHERE status = 'CLOSED' LIMIT 1");
    await expectSqlState(
      pool.query('UPDATE positions SET realized_pnl = realized_pnl + 1 WHERE id = $1', [
        rows[0].id,
      ]),
      '23001',
    );
    await expectSqlState(pool.query('DELETE FROM positions WHERE id = $1', [rows[0].id]), '23001');
    void userId;
  });

  it('enforces the trade P&L shape and one trade per order', async () => {
    const { userId, token, instrument } = await setup('tradechk');
    await marketOrder(app, token, { instrumentId: instrument.id, side: 'BUY', quantity: 1 });

    const [buyTrade] = await tradesFor(userId);
    expect(buyTrade.net_pnl).toBeNull();
    expect(buyTrade.cost_basis).toBeNull();

    // A second trade for the same order violates the unique order_id.
    await expectSqlState(
      pool.query(
        `INSERT INTO trades (order_id, user_id, instrument_id, position_id, side, quantity,
                             price, turnover, charge_schedule_id, charges, total_charges,
                             net_amount, executed_while_market_closed, wallet_entry_id,
                             holding_entry_id)
         SELECT order_id, user_id, instrument_id, position_id, side, quantity, price,
                turnover, charge_schedule_id, charges, total_charges, net_amount,
                executed_while_market_closed, wallet_entry_id, holding_entry_id
           FROM trades WHERE id = $1`,
        [buyTrade.id],
      ),
      '23505',
    );

    // A holding ledger entry cannot repeat the same (reference, entry_type).
    await expectSqlState(
      pool.query(
        `INSERT INTO holding_transactions (holding_id, user_id, instrument_id, entry_type,
                                           quantity_delta, quantity_after,
                                           reserved_quantity_after, invested_after,
                                           buy_charges_after, reference_type, reference_id,
                                           description)
         SELECT holding_id, user_id, instrument_id, entry_type, quantity_delta, quantity_after,
                reserved_quantity_after, invested_after, buy_charges_after, reference_type,
                reference_id, description
           FROM holding_transactions LIMIT 1`,
      ),
      '23505',
    );
  });

  it('refuses a holding ledger entry that moves nothing', async () => {
    const { userId, token, instrument } = await setup('ledgerchk');
    await marketOrder(app, token, { instrumentId: instrument.id, side: 'BUY', quantity: 1 });

    const { rows } = await pool.query('SELECT * FROM holdings WHERE user_id = $1', [userId]);
    await expectSqlState(
      pool.query(
        `INSERT INTO holding_transactions (holding_id, user_id, instrument_id, entry_type,
                                           quantity_after, reserved_quantity_after,
                                           invested_after, buy_charges_after,
                                           reference_type, reference_id, description)
         VALUES ($1, $2, $3, 'BUY_FILL', 0, 0, 0, 0, 'order', $4, 'noop')`,
        [rows[0].id, userId, instrument.id, randomUUID()],
      ),
      '23514',
    );
  });

  it('guarantees the wallet can never go negative', async () => {
    const { userId } = await setup('walletchk');
    await expectSqlState(
      pool.query('UPDATE wallets SET available_balance = -1 WHERE user_id = $1', [userId]),
      '23514',
    );
    const wallet = await walletFor(userId);
    expect(wallet.available_balance).not.toBe('-1.0000');
  });
});
