import { pool } from '../db/pool.js';

export async function start(job, db = pool) {
  const { rows } = await db.query(
    `INSERT INTO market_sync_log (job, status, started_at) VALUES ($1, 'running', now()) RETURNING id`,
    [job],
  );
  return rows[0].id;
}

export async function finish(id, { status, details = null, error = null }, db = pool) {
  await db.query(
    `UPDATE market_sync_log
        SET finished_at = now(), status = $2, details = $3::jsonb, error = $4
      WHERE id = $1`,
    [id, status, details ? JSON.stringify(details) : null, error],
  );
}

export async function latestPerJob(db = pool) {
  const { rows } = await db.query(
    `SELECT DISTINCT ON (job) job, id, status, started_at, finished_at, details, error
       FROM market_sync_log
      ORDER BY job, started_at DESC`,
  );
  return rows;
}

export async function recentErrors(limit = 5, db = pool) {
  const { rows } = await db.query(
    `SELECT job, started_at, status, error, details
       FROM market_sync_log
      WHERE status IN ('failed', 'partial') OR error IS NOT NULL
      ORDER BY started_at DESC
      LIMIT $1`,
    [limit],
  );
  return rows;
}
