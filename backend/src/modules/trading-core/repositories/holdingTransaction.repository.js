import { pool } from '../db/pool.js';

/**
 * The permanent share ledger. Append-only: the database rejects UPDATE,
 * DELETE and TRUNCATE (see the trading migration).
 */
const COLUMNS = `id, holding_id, user_id, instrument_id, entry_type, quantity_delta,
  reserved_quantity_delta, invested_delta, buy_charges_delta, quantity_after,
  reserved_quantity_after, invested_after, buy_charges_after, reference_type,
  reference_id, description, created_at`;

export async function insert(entry, client = pool) {
  const { rows } = await client.query(
    `INSERT INTO holding_transactions (
       holding_id, user_id, instrument_id, entry_type, quantity_delta,
       reserved_quantity_delta, invested_delta, buy_charges_delta, quantity_after,
       reserved_quantity_after, invested_after, buy_charges_after,
       reference_type, reference_id, description
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
     RETURNING ${COLUMNS}`,
    [
      entry.holdingId,
      entry.userId,
      entry.instrumentId,
      entry.entryType,
      entry.quantityDelta ?? 0,
      entry.reservedQuantityDelta ?? 0,
      entry.investedDelta ?? '0.0000',
      entry.buyChargesDelta ?? '0.0000',
      entry.quantityAfter,
      entry.reservedQuantityAfter,
      entry.investedAfter,
      entry.buyChargesAfter,
      entry.referenceType,
      entry.referenceId,
      entry.description,
    ],
  );
  return rows[0];
}

export async function listForHolding(holdingId, client = pool) {
  const { rows } = await client.query(
    `SELECT ${COLUMNS} FROM holding_transactions
      WHERE holding_id = $1
      ORDER BY created_at, id`,
    [holdingId],
  );
  return rows;
}

export async function findByReference(referenceType, referenceId, client = pool) {
  const { rows } = await client.query(
    `SELECT ${COLUMNS} FROM holding_transactions
      WHERE reference_type = $1 AND reference_id = $2
      ORDER BY created_at, id`,
    [referenceType, referenceId],
  );
  return rows;
}
