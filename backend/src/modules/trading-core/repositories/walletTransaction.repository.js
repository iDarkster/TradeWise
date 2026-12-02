import { pool } from '../db/pool.js';

const ENTRY_COLUMNS = `id, wallet_id, entry_type, available_delta, reserved_delta,
                       available_after, reserved_after, description, reference_type,
                       reference_id, idempotency_key, created_by, metadata, created_at`;

function filters({ walletId, types, from, to }) {
  const values = [walletId];
  const clauses = ['wallet_id = $1'];

  if (types && types.length > 0) {
    values.push(types);
    clauses.push(`entry_type = ANY($${values.length}::wallet_entry_type[])`);
  }
  if (from) {
    values.push(from);
    clauses.push(`created_at >= $${values.length}::date`);
  }
  if (to) {
    // `to` is inclusive: the whole IST/local day is included.
    values.push(to);
    clauses.push(`created_at < ($${values.length}::date + INTERVAL '1 day')`);
  }

  return { where: clauses.join(' AND '), values };
}

/**
 * Ledger page for one wallet. Ordering is (created_at, id) so entries with the
 * same timestamp never shuffle between pages; both columns are indexed.
 */
export async function listTransactions(
  { walletId, types, from, to, order = 'desc', limit, offset },
  client = pool,
) {
  const { where, values } = filters({ walletId, types, from, to });
  const direction = order === 'asc' ? 'ASC' : 'DESC';
  values.push(limit, offset);

  const { rows } = await client.query(
    `SELECT ${ENTRY_COLUMNS}
       FROM wallet_transactions
      WHERE ${where}
      ORDER BY created_at ${direction}, id ${direction}
      LIMIT $${values.length - 1} OFFSET $${values.length}`,
    values,
  );
  return rows;
}

export async function countTransactions({ walletId, types, from, to }, client = pool) {
  const { where, values } = filters({ walletId, types, from, to });
  const { rows } = await client.query(
    `SELECT COUNT(*)::int AS count FROM wallet_transactions WHERE ${where}`,
    values,
  );
  return rows[0].count;
}

export async function findLatest(walletId, limit, client = pool) {
  const { rows } = await client.query(
    `SELECT ${ENTRY_COLUMNS}
       FROM wallet_transactions
      WHERE wallet_id = $1
      ORDER BY created_at DESC, id DESC
      LIMIT $2`,
    [walletId, limit],
  );
  return rows;
}

export async function findByIdempotencyKey(walletId, idempotencyKey, client = pool) {
  const { rows } = await client.query(
    `SELECT ${ENTRY_COLUMNS}
       FROM wallet_transactions
      WHERE wallet_id = $1 AND idempotency_key = $2`,
    [walletId, idempotencyKey],
  );
  return rows[0] ?? null;
}

export async function insert(entry, client = pool) {
  const { rows } = await client.query(
    `INSERT INTO wallet_transactions (
       wallet_id, entry_type, available_delta, reserved_delta,
       available_after, reserved_after, description, reference_type,
       reference_id, idempotency_key, created_by, metadata
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb)
     RETURNING ${ENTRY_COLUMNS}`,
    [
      entry.walletId,
      entry.entryType,
      entry.availableDelta,
      entry.reservedDelta,
      entry.availableAfter,
      entry.reservedAfter,
      entry.description,
      entry.referenceType ?? null,
      entry.referenceId ?? null,
      entry.idempotencyKey ?? null,
      entry.createdBy ?? null,
      JSON.stringify(entry.metadata ?? {}),
    ],
  );
  return rows[0];
}

/**
 * Capital the user actually started with: every initial/admin credit minus
 * every admin debit. Order reserves and settlements are trading, not capital.
 */
export async function sumStartingCapital(userId, client = pool) {
  const { rows } = await client.query(
    `SELECT COALESCE(SUM(t.available_delta + t.reserved_delta), 0) AS starting_capital
       FROM wallet_transactions t
       JOIN wallets w ON w.id = t.wallet_id
      WHERE w.user_id = $1
        AND t.entry_type IN ('INITIAL_CREDIT', 'ADMIN_CREDIT', 'ADMIN_DEBIT')`,
    [userId],
  );
  return rows[0].starting_capital;
}

export async function countForWallet(walletId, client = pool) {
  const { rows } = await client.query(
    'SELECT COUNT(*)::int AS count FROM wallet_transactions WHERE wallet_id = $1',
    [walletId],
  );
  return rows[0].count;
}
