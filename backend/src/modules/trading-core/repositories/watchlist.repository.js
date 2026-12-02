import { pool } from '../db/pool.js';

/**
 * Watchlist SQL only. Every statement is scoped by user_id in the caller, so a
 * foreign list id is indistinguishable from a missing one (404, never 403).
 */

const LIST_COLUMNS = `w.id, w.user_id, w.name, w.is_default, w.created_at, w.updated_at,
  (SELECT count(*)::int FROM watchlist_items wi WHERE wi.watchlist_id = w.id) AS item_count`;

/**
 * Serialises every operation that must respect a per-user limit (list count,
 * default-list creation). This lock is scoped to watchlists and is deliberately
 * SEPARATE from the orders -> wallets -> holdings lock order: watchlist writes
 * never acquire those locks and trading never acquires this one.
 */
export async function lockUserScope(userId, client = pool) {
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
    `watchlists:${userId}`,
  ]);
}

export async function listForUser(userId, client = pool) {
  const { rows } = await client.query(
    `SELECT ${LIST_COLUMNS}
       FROM watchlists w
      WHERE w.user_id = $1
      ORDER BY w.is_default DESC, w.created_at ASC, w.id ASC`,
    [userId],
  );
  return rows;
}

export async function findByIdForUser(id, userId, client = pool) {
  const { rows } = await client.query(
    `SELECT ${LIST_COLUMNS} FROM watchlists w WHERE w.id = $1 AND w.user_id = $2`,
    [id, userId],
  );
  return rows[0] ?? null;
}

/**
 * Row lock used when adding items, so the 50-item limit is never raced. The
 * lock is on the watchlist row, not the user, because the limit is per list.
 */
export async function findByIdForUserForUpdate(id, userId, client = pool) {
  const { rows } = await client.query(
    `SELECT ${LIST_COLUMNS} FROM watchlists w WHERE w.id = $1 AND w.user_id = $2 FOR UPDATE OF w`,
    [id, userId],
  );
  return rows[0] ?? null;
}

export async function findDefault(userId, client = pool) {
  const { rows } = await client.query(
    `SELECT ${LIST_COLUMNS} FROM watchlists w
      WHERE w.user_id = $1 AND w.is_default = true`,
    [userId],
  );
  return rows[0] ?? null;
}

/**
 * Idempotent default-list creation. The caller holds the per-user advisory
 * lock; ON CONFLICT DO NOTHING plus the partial unique index make this safe
 * even if that lock is ever bypassed.
 */
export async function insertDefault(userId, name, client = pool) {
  await client.query(
    `INSERT INTO watchlists (user_id, name, is_default)
     VALUES ($1, $2, true)
     ON CONFLICT DO NOTHING`,
    [userId, name],
  );
  return findDefault(userId, client);
}

export async function insert({ userId, name }, client = pool) {
  const { rows } = await client.query(
    `INSERT INTO watchlists (user_id, name)
     VALUES ($1, $2)
     RETURNING id`,
    [userId, name],
  );
  return findByIdForUser(rows[0].id, userId, client);
}

export async function countForUser(userId, client = pool) {
  const { rows } = await client.query(
    `SELECT count(*)::int AS total FROM watchlists WHERE user_id = $1`,
    [userId],
  );
  return rows[0]?.total ?? 0;
}

export async function updateName({ id, userId, name }, client = pool) {
  const { rowCount } = await client.query(
    `UPDATE watchlists SET name = $3 WHERE id = $1 AND user_id = $2`,
    [id, userId, name],
  );
  if (rowCount === 0) return null;
  return findByIdForUser(id, userId, client);
}

export async function deleteById({ id, userId }, client = pool) {
  const { rowCount } = await client.query(`DELETE FROM watchlists WHERE id = $1 AND user_id = $2`, [
    id,
    userId,
  ]);
  return rowCount > 0;
}

export async function listItems(watchlistId, client = pool) {
  const { rows } = await client.query(
    `SELECT wi.id AS item_id, wi.added_at, wi.instrument_id,
            i.exchange, i.symbol, i.name, i.instrument_type, i.sector,
            i.is_active, i.is_tradable, i.currency, i.logo_url
       FROM watchlist_items wi
       JOIN instruments i ON i.id = wi.instrument_id
      WHERE wi.watchlist_id = $1
      ORDER BY wi.added_at DESC, wi.id DESC`,
    [watchlistId],
  );
  return rows;
}

export async function countItems(watchlistId, client = pool) {
  const { rows } = await client.query(
    `SELECT count(*)::int AS total FROM watchlist_items WHERE watchlist_id = $1`,
    [watchlistId],
  );
  return rows[0]?.total ?? 0;
}

export async function findItem({ watchlistId, instrumentId }, client = pool) {
  const { rows } = await client.query(
    `SELECT wi.id AS item_id, wi.added_at, wi.instrument_id,
            i.exchange, i.symbol, i.name, i.instrument_type, i.sector,
            i.is_active, i.is_tradable, i.currency, i.logo_url
       FROM watchlist_items wi
       JOIN instruments i ON i.id = wi.instrument_id
      WHERE wi.watchlist_id = $1 AND wi.instrument_id = $2`,
    [watchlistId, instrumentId],
  );
  return rows[0] ?? null;
}

export async function insertItem({ watchlistId, instrumentId }, client = pool) {
  const { rows } = await client.query(
    `INSERT INTO watchlist_items (watchlist_id, instrument_id)
     VALUES ($1, $2)
     ON CONFLICT (watchlist_id, instrument_id) DO NOTHING
     RETURNING id`,
    [watchlistId, instrumentId],
  );
  void rows;
  return findItem({ watchlistId, instrumentId }, client);
}

export async function deleteItem({ watchlistId, instrumentId }, client = pool) {
  const { rowCount } = await client.query(
    `DELETE FROM watchlist_items WHERE watchlist_id = $1 AND instrument_id = $2`,
    [watchlistId, instrumentId],
  );
  return rowCount > 0;
}

/** instrumentId -> [watchlistId, ...] for the caller's lists only. */
export async function membershipForUser(userId, instrumentIds, client = pool) {
  const { rows } = await client.query(
    `SELECT wi.instrument_id, wi.watchlist_id
       FROM watchlist_items wi
       JOIN watchlists w ON w.id = wi.watchlist_id
      WHERE w.user_id = $1 AND wi.instrument_id = ANY($2::uuid[])`,
    [userId, instrumentIds],
  );
  return rows;
}
