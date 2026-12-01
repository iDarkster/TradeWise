import { pool } from '../db/pool.js';

/**
 * Trades — immutable execution records. Rows are inserted once, at execution,
 * inside the same transaction as the cash and share movements.
 */
const COLUMNS = `id, order_id, user_id, instrument_id, position_id, side, quantity, price,
  turnover, charge_schedule_id, charges, total_charges, net_amount, price_as_of,
  price_source, executed_while_market_closed, wallet_entry_id, holding_entry_id,
  cost_basis, allocated_buy_charges, gross_pnl, net_pnl, executed_at`;

export async function insert(trade, client = pool) {
  const { rows } = await client.query(
    `INSERT INTO trades (
       id, order_id, user_id, instrument_id, position_id, side, quantity, price,
       turnover, charge_schedule_id, charges, total_charges, net_amount, price_as_of,
       price_source, executed_while_market_closed, wallet_entry_id, holding_entry_id,
       cost_basis, allocated_buy_charges, gross_pnl, net_pnl, executed_at
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12, $13, $14,
             $15, $16, $17, $18, $19, $20, $21, $22, COALESCE($23, now()))
     RETURNING ${COLUMNS}`,
    [
      trade.id,
      trade.orderId,
      trade.userId,
      trade.instrumentId,
      trade.positionId,
      trade.side,
      trade.quantity,
      trade.price,
      trade.turnover,
      trade.chargeScheduleId,
      JSON.stringify(trade.charges),
      trade.totalCharges,
      trade.netAmount,
      trade.priceAsOf ?? null,
      trade.priceSource ?? null,
      trade.executedWhileMarketClosed,
      trade.walletEntryId,
      trade.holdingEntryId,
      trade.costBasis ?? null,
      trade.allocatedBuyCharges ?? null,
      trade.grossPnl ?? null,
      trade.netPnl ?? null,
      trade.executedAt ?? null,
    ],
  );
  return rows[0];
}

export async function findByOrderId(orderId, client = pool) {
  const { rows } = await client.query(`SELECT ${COLUMNS} FROM trades WHERE order_id = $1`, [
    orderId,
  ]);
  return rows[0] ?? null;
}

export async function listByOrderIds(orderIds, client = pool) {
  if (orderIds.length === 0) return [];
  const { rows } = await client.query(
    `SELECT ${COLUMNS} FROM trades WHERE order_id = ANY($1::uuid[])`,
    [orderIds],
  );
  return rows;
}

export async function findByIdForUser(id, userId, client = pool) {
  const { rows } = await client.query(
    `SELECT ${COLUMNS} FROM trades WHERE id = $1 AND user_id = $2`,
    [id, userId],
  );
  return rows[0] ?? null;
}

function buildFilter({ userId, side, instrumentId, from, to }) {
  const values = [];
  const clauses = [];

  if (userId) {
    values.push(userId);
    clauses.push(`t.user_id = $${values.length}`);
  }
  if (side) {
    values.push(side);
    clauses.push(`t.side = $${values.length}`);
  }
  if (instrumentId) {
    values.push(instrumentId);
    clauses.push(`t.instrument_id = $${values.length}`);
  }
  if (from) {
    values.push(from);
    clauses.push(`t.executed_at >= $${values.length}::date`);
  }
  if (to) {
    values.push(to);
    clauses.push(`t.executed_at < ($${values.length}::date + INTERVAL '1 day')`);
  }

  return { where: clauses.length ? `WHERE ${clauses.join(' AND ')}` : '', values };
}

export async function list(
  { userId, side = null, instrumentId = null, from = null, to = null, limit, offset },
  client = pool,
) {
  const { where, values } = buildFilter({ userId, side, instrumentId, from, to });
  values.push(limit, offset);

  const { rows } = await client.query(
    // t.* keeps the join unambiguous (instruments also has id/name columns).
    `SELECT t.*,
            i.symbol, i.exchange, i.name, i.sector, i.currency
       FROM trades t
       JOIN instruments i ON i.id = t.instrument_id
      ${where}
      ORDER BY t.executed_at DESC, t.id DESC
      LIMIT $${values.length - 1} OFFSET $${values.length}`,
    values,
  );
  return rows;
}

export async function count(
  { userId, side = null, instrumentId = null, from = null, to = null },
  client = pool,
) {
  const { where, values } = buildFilter({ userId, side, instrumentId, from, to });
  const { rows } = await client.query(
    `SELECT count(*)::int AS total FROM trades t ${where}`,
    values,
  );
  return rows[0]?.total ?? 0;
}

/** Platform-wide trades with the owner, for the admin trading monitor. */
export async function listAdmin(
  { userId = null, side = null, instrumentId = null, from = null, to = null, limit, offset },
  client = pool,
) {
  const { where, values } = buildFilter({ userId, side, instrumentId, from, to });
  values.push(limit, offset);
  const { rows } = await client.query(
    `SELECT t.*, i.symbol, i.exchange, i.name AS instrument_name,
            i.sector, i.currency, u.full_name AS user_full_name, u.email AS user_email
       FROM trades t
       JOIN instruments i ON i.id = t.instrument_id
       JOIN trading.user_directory u ON u.id = t.user_id
      ${where}
      ORDER BY t.executed_at DESC, t.id DESC
      LIMIT $${values.length - 1} OFFSET $${values.length}`,
    values,
  );
  return rows;
}

/**
 * Ascending export rows for the CSV download. The caller passes an explicit
 * limit (cap + 1) so the export never loads unbounded data.
 */
export async function listForExport(
  { userId, side = null, instrumentId = null, from = null, to = null },
  { limit, client = pool } = {},
) {
  const { where, values } = buildFilter({ userId, side, instrumentId, from, to });
  values.push(limit);

  const { rows } = await client.query(
    `SELECT t.*, i.symbol, i.exchange, i.name
       FROM trades t
       JOIN instruments i ON i.id = t.instrument_id
      ${where}
      ORDER BY t.executed_at ASC, t.id ASC
      LIMIT $${values.length}`,
    values,
  );
  return rows;
}

/** Lifetime P&L and charges for the portfolio summary. */
export async function aggregateForUser(userId, client = pool) {
  const { rows } = await client.query(
    `SELECT COALESCE(sum(net_pnl), 0) AS realized_pnl,
            COALESCE(sum(total_charges), 0) AS total_charges,
            count(*)::int AS trade_count
       FROM trades
      WHERE user_id = $1`,
    [userId],
  );
  return rows[0];
}

/** Lifetime totals used by the Portfolio analysis page. */
export async function analysisTotals(userId, client = pool) {
  const { rows } = await client.query(
    `SELECT COALESCE(sum(net_pnl), 0) AS realized_pnl,
            COALESCE(sum(total_charges), 0) AS total_charges,
            COALESCE(sum(turnover), 0) AS traded_value,
            count(*)::int AS trade_count
       FROM trades
      WHERE user_id = $1`,
    [userId],
  );
  return rows[0];
}

/**
 * Charges grouped by component code across every trade. The label is taken
 * from the stored snapshot so historical labels never drift.
 */
export async function chargesByComponent(userId, client = pool) {
  const { rows } = await client.query(
    `SELECT c->>'code' AS code,
            MAX(c->>'label') AS label,
            SUM((c->>'amount')::numeric) AS amount
       FROM trades t
       CROSS JOIN LATERAL jsonb_array_elements(t.charges->'charges') AS c
      WHERE t.user_id = $1
      GROUP BY c->>'code'
      ORDER BY amount DESC, code ASC`,
    [userId],
  );
  return rows;
}

export async function listForPosition(positionId, client = pool) {
  const { rows } = await client.query(
    `SELECT ${COLUMNS} FROM trades WHERE position_id = $1 ORDER BY executed_at, id`,
    [positionId],
  );
  return rows;
}
