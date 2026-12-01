import { pool } from '../db/pool.js';

/** Key/value platform settings, read inside the caller's transaction. */
export async function findByKey(key, client = pool) {
  const { rows } = await client.query(
    `SELECT key, value, updated_by, created_at, updated_at
       FROM platform_settings
      WHERE key = $1`,
    [key],
  );
  return rows[0] ?? null;
}

export async function upsert({ key, value, updatedBy = null }, client = pool) {
  const { rows } = await client.query(
    `INSERT INTO platform_settings (key, value, updated_by)
     VALUES ($1, $2::jsonb, $3)
     ON CONFLICT (key) DO UPDATE
       SET value = EXCLUDED.value,
           updated_by = EXCLUDED.updated_by,
           updated_at = now()
     RETURNING key, value, updated_by, created_at, updated_at`,
    [key, JSON.stringify(value), updatedBy],
  );
  return rows[0];
}
