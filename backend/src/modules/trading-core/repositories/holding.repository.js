import { pool } from '../db/pool.js';

/**
 * Holdings repository — the CURRENT share balance per user+instrument.
 *
 * Lock order: holdings are always the LAST lock taken (orders -> wallets ->
 * holdings). `ensureForUserInstrument` creates the row if needed and locks it,
 * which serialises every share movement for that user+instrument.
 */
const COLUMNS = `id, user_id, instrument_id, quantity, reserved_quantity, invested_amount,
  buy_charges_basis, current_position_id, created_at, updated_at`;

export async function ensureForUserInstrument({ userId, instrumentId }, client = pool) {
  await client.query(
    `INSERT INTO holdings (user_id, instrument_id)
     VALUES ($1, $2)
     ON CONFLICT (user_id, instrument_id) DO NOTHING`,
    [userId, instrumentId],
  );

  const { rows } = await client.query(
    `SELECT ${COLUMNS} FROM holdings
      WHERE user_id = $1 AND instrument_id = $2
      FOR UPDATE`,
    [userId, instrumentId],
  );
  return rows[0] ?? null;
}

export async function findByUserInstrument(userId, instrumentId, client = pool) {
  const { rows } = await client.query(
    `SELECT ${COLUMNS} FROM holdings WHERE user_id = $1 AND instrument_id = $2`,
    [userId, instrumentId],
  );
  return rows[0] ?? null;
}

export async function findById(id, client = pool) {
  const { rows } = await client.query(`SELECT ${COLUMNS} FROM holdings WHERE id = $1`, [id]);
  return rows[0] ?? null;
}

/**
 * Writes the complete post-movement state. Callers pass every column so a
 * partial update can never silently drop the cost basis.
 */
export async function update(
  id,
  { quantity, reservedQuantity, investedAmount, buyChargesBasis, currentPositionId },
  client = pool,
) {
  const { rows } = await client.query(
    `UPDATE holdings
        SET quantity = $2,
            reserved_quantity = $3,
            invested_amount = $4,
            buy_charges_basis = $5,
            current_position_id = $6
      WHERE id = $1
      RETURNING ${COLUMNS}`,
    [id, quantity, reservedQuantity, investedAmount, buyChargesBasis, currentPositionId],
  );
  return rows[0] ?? null;
}

/** Holdings with shares, joined to their instrument for the portfolio page. */
export async function listWithQuantity(userId, client = pool) {
  const { rows } = await client.query(
    `SELECT h.id, h.user_id, h.instrument_id, h.quantity, h.reserved_quantity,
            h.invested_amount, h.buy_charges_basis, h.current_position_id,
            h.created_at, h.updated_at,
            i.symbol, i.exchange, i.name, i.sector, i.currency, i.logo_url,
            p.opened_at AS position_opened_at
       FROM holdings h
       JOIN instruments i ON i.id = h.instrument_id
       LEFT JOIN positions p ON p.id = h.current_position_id
      WHERE h.user_id = $1 AND h.quantity > 0
      ORDER BY i.symbol ASC`,
    [userId],
  );
  return rows;
}

/**
 * The single valued-holding row for one instrument (same projection as
 * `listWithQuantity`). Returns null when the user holds no shares of it.
 */
export async function findWithQuantityForInstrument(userId, instrumentId, client = pool) {
  const { rows } = await client.query(
    `SELECT h.id, h.user_id, h.instrument_id, h.quantity, h.reserved_quantity,
            h.invested_amount, h.buy_charges_basis, h.current_position_id,
            h.created_at, h.updated_at,
            i.symbol, i.exchange, i.name, i.sector, i.currency, i.logo_url,
            p.opened_at AS position_opened_at
       FROM holdings h
       JOIN instruments i ON i.id = h.instrument_id
       LEFT JOIN positions p ON p.id = h.current_position_id
      WHERE h.user_id = $1 AND h.instrument_id = $2 AND h.quantity > 0`,
    [userId, instrumentId],
  );
  return rows[0] ?? null;
}

/** Buy charges still embedded in the cost of shares the user holds. */
export async function sumBuyChargesBasis(userId, client = pool) {
  const { rows } = await client.query(
    `SELECT COALESCE(SUM(buy_charges_basis), 0) AS buy_charges_basis
       FROM holdings
      WHERE user_id = $1`,
    [userId],
  );
  return rows[0].buy_charges_basis;
}

/** Every holding row for a user (including empty ones) — reconciliation only. */
export async function listAll(userId, client = pool) {
  const { rows } = await client.query(
    `SELECT ${COLUMNS} FROM holdings WHERE user_id = $1 ORDER BY instrument_id`,
    [userId],
  );
  return rows;
}
