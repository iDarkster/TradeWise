import { pool } from '../db/pool.js';

export async function get(instrumentId, range, db = pool) {
  const { rows } = await db.query(
    `SELECT instrument_id, range, interval, payload, fetched_at, expires_at
       FROM market_chart_cache
      WHERE instrument_id = $1 AND range = $2`,
    [instrumentId, range],
  );
  return rows[0] ?? null;
}

export async function upsert(
  { instrumentId, range, interval, payload, fetchedAt, expiresAt },
  db = pool,
) {
  await db.query(
    `INSERT INTO market_chart_cache (instrument_id, range, interval, payload, fetched_at, expires_at)
     VALUES ($1, $2, $3, $4::jsonb, $5, $6)
     ON CONFLICT (instrument_id, range) DO UPDATE
       SET interval = EXCLUDED.interval,
           payload = EXCLUDED.payload,
           fetched_at = EXCLUDED.fetched_at,
           expires_at = EXCLUDED.expires_at`,
    [instrumentId, range, interval, JSON.stringify(payload), fetchedAt, expiresAt],
  );
}
