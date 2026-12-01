import { authHeaders } from './auth.js';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { withTransaction } from '../../../src/modules/trading-core/db/pool.js';
import { invalidateTradingConfigCache } from '../../../src/modules/trading-core/services/trading/tradingConfig.service.js';
import * as holdings from '../../../src/modules/trading-core/repositories/holding.repository.js';
import * as holdLedger from '../../../src/modules/trading-core/repositories/holdingTransaction.repository.js';
import * as orderRepo from '../../../src/modules/trading-core/repositories/order.repository.js';
import * as walletService from '../../../src/modules/trading-core/services/wallet.service.js';
import { pool } from './db.js';
import { createInstrument, insertQuote } from './market.js';

/** Deterministic fixtures and readers for the trading suites. */

export const DEFAULT_CONFIG = {
  mode: 'PRACTICE',
  priceBandPercent: '20',
  maxOrderValue: '10000000.0000',
  pendingOrderExpiryDays: 7,
  maxPendingOrdersPerUser: 50,
};

export function newClientOrderId(prefix = 'test-order') {
  return `${prefix}-${randomUUID()}`;
}

/** Creates an active, tradable equity with one cached quote. */
export async function seedInstrument({
  symbol = 'TESTCO',
  price = '1000.0000',
  previousClose = '990.0000',
  sector = 'Technology',
} = {}) {
  const instrument = await createInstrument({ symbol, name: `${symbol} Ltd`, sector });
  await insertQuote(instrument.id, { price, previousClose, marketState: 'closed' });
  return instrument;
}

/** Replaces the cached quote (price, previous close, age). */
export async function setQuote(
  instrumentId,
  { price, previousClose = null, fetchedAt = new Date(), providerTime = null } = {},
) {
  const previous = previousClose ?? String(Number(price) - 10);
  await insertQuote(instrumentId, {
    price,
    previousClose: previous,
    fetchedAt,
    providerTime: providerTime ?? fetchedAt,
    changePercent: '0.0000',
  });
  // insertQuote's upsert deliberately does not touch previous_close, so update
  // it explicitly: day-change assertions depend on it.
  await pool.query(
    `UPDATE market_quotes
        SET previous_close = $2, provider_time = $3, fetched_at = $4
      WHERE instrument_id = $1`,
    [instrumentId, previous, providerTime ?? fetchedAt, fetchedAt],
  );
}

export async function setTradingConfig(overrides = {}, { client = pool } = {}) {
  const value = { ...DEFAULT_CONFIG, ...overrides };
  await client.query(
    `INSERT INTO platform_settings (key, value, updated_by)
     VALUES ('trading_config', $1::jsonb, NULL)
     ON CONFLICT (key) DO UPDATE
       SET value = EXCLUDED.value, updated_by = NULL, updated_at = now()`,
    [JSON.stringify(value)],
  );
  invalidateTradingConfigCache();
  return value;
}

export const bearer = authHeaders;

export async function place(app, token, body) {
  return request(app).post('/api/orders').set(bearer(token)).send(body);
}

export async function preview(app, token, body) {
  return request(app).post('/api/orders/preview').set(bearer(token)).send(body);
}

export async function cancel(app, token, id) {
  return request(app).post(`/api/orders/${id}/cancel`).set(bearer(token));
}

/** Places a MARKET order and returns the created order (asserting success). */
export async function marketOrder(app, token, { instrumentId, side, quantity }) {
  const response = await place(app, token, {
    instrumentId,
    side,
    orderType: 'MARKET',
    quantity,
    clientOrderId: newClientOrderId(),
  });
  if (response.status !== 201) {
    throw new Error(`order placement failed: ${response.status} ${JSON.stringify(response.body)}`);
  }
  return response.body.data.order;
}

export async function walletFor(userId) {
  const { rows } = await pool.query('SELECT * FROM wallets WHERE user_id = $1', [userId]);
  return rows[0];
}

export async function entriesFor(userId) {
  const { rows } = await pool.query(
    `SELECT t.* FROM wallet_transactions t
       JOIN wallets w ON w.id = t.wallet_id
      WHERE w.user_id = $1
      ORDER BY t.created_at, t.id`,
    [userId],
  );
  return rows;
}

export async function holdingFor(userId, instrumentId) {
  const { rows } = await pool.query(
    'SELECT * FROM holdings WHERE user_id = $1 AND instrument_id = $2',
    [userId, instrumentId],
  );
  return rows[0] ?? null;
}

export async function holdingEntriesFor(userId) {
  const { rows } = await pool.query(
    `SELECT * FROM holding_transactions WHERE user_id = $1 ORDER BY created_at, id`,
    [userId],
  );
  return rows;
}

export async function ordersFor(userId) {
  const { rows } = await pool.query(
    'SELECT * FROM orders WHERE user_id = $1 ORDER BY placed_at, id',
    [userId],
  );
  return rows;
}

export async function tradesFor(userId) {
  const { rows } = await pool.query(
    'SELECT * FROM trades WHERE user_id = $1 ORDER BY executed_at, id',
    [userId],
  );
  return rows;
}

export async function positionsFor(userId) {
  const { rows } = await pool.query(
    'SELECT * FROM positions WHERE user_id = $1 ORDER BY opened_at, id',
    [userId],
  );
  return rows;
}

export async function outboxFor(userId) {
  const { rows } = await pool.query(
    'SELECT * FROM outbox_events WHERE user_id = $1 ORDER BY created_at, id',
    [userId],
  );
  return rows;
}

/**
 * Inserts a PENDING BUY order that was placed `daysAgo` days ago (and is
 * already past its validity window), with its funds properly reserved. Used by
 * the expiry suite: valid_until is immutable after insert, so an old order has
 * to be *created* old.
 */
/**
 * A PENDING SELL that was placed `daysAgo` days ago with its shares already
 * reserved — the fixture the expiry suite needs (valid_until is immutable, so
 * an old order must be created old).
 */
export async function seedStalePendingSellOrder({
  userId,
  instrumentId,
  quantity = 1,
  daysAgo = 8,
} = {}) {
  const placedAt = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000);
  const validUntil = new Date(Date.now() - 24 * 60 * 60 * 1000);

  return withTransaction(async (client) => {
    const order = await orderRepo.insert(
      {
        userId,
        instrumentId,
        side: 'SELL',
        orderType: 'LIMIT',
        quantity,
        limitPrice: '1.0000',
        status: 'PENDING',
        reservationState: 'HELD',
        reservedAmount: '0.0000',
        reservedQuantity: quantity,
        clientOrderId: newClientOrderId('expired-sell'),
        placedAt,
        validUntil,
      },
      client,
    );

    const holding = await holdings.ensureForUserInstrument({ userId, instrumentId }, client);
    const reservedAfter = holding.reserved_quantity + quantity;
    await holdings.update(
      holding.id,
      {
        quantity: holding.quantity,
        reservedQuantity: reservedAfter,
        investedAmount: holding.invested_amount,
        buyChargesBasis: holding.buy_charges_basis,
        currentPositionId: holding.current_position_id,
      },
      client,
    );
    await holdLedger.insert(
      {
        holdingId: holding.id,
        userId,
        instrumentId,
        entryType: 'SELL_RESERVE',
        reservedQuantityDelta: quantity,
        quantityAfter: holding.quantity,
        reservedQuantityAfter: reservedAfter,
        investedAfter: holding.invested_amount,
        buyChargesAfter: holding.buy_charges_basis,
        referenceType: 'order',
        referenceId: order.id,
        description: 'Reserve for an old sell order',
      },
      client,
    );

    return order;
  });
}

export async function seedStalePendingBuyOrder({
  userId,
  instrumentId,
  amount = '1000.0000',
  daysAgo = 8,
} = {}) {
  const placedAt = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000);
  const validUntil = new Date(Date.now() - 24 * 60 * 60 * 1000);

  return withTransaction(async (client) => {
    const order = await orderRepo.insert(
      {
        userId,
        instrumentId,
        side: 'BUY',
        orderType: 'LIMIT',
        quantity: 1,
        limitPrice: '1.0000',
        status: 'PENDING',
        reservationState: 'HELD',
        reservedAmount: amount,
        reservedQuantity: 0,
        clientOrderId: newClientOrderId('expired'),
        placedAt,
        validUntil,
      },
      client,
    );

    await walletService.reserve(
      client,
      { userId },
      {
        amount,
        entryType: 'ORDER_RESERVE',
        referenceType: 'order',
        referenceId: order.id,
        idempotencyKey: `order-reserve:${order.id}`,
        description: 'Reserve for an old pending order',
      },
    );

    return order;
  });
}
