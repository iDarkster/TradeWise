import { pool } from '../db/pool.js';
import {
  OUTBOX_RETENTION_DAYS,
  OUTBOX_UNPROCESSED_RETENTION_DAYS,
} from '../config/outbox.js';

/**
 * Transactional outbox SQL (Module 12 additions: retry/backoff/dead letter).
 * The INSERT is used by the trading engine inside its own transaction.
 */

export async function emit(client, { userId = null, eventType, payload = {} }) {
  const { rows } = await client.query(
    `INSERT INTO outbox_events (user_id, event_type, payload)
     VALUES ($1, $2, $3::jsonb)
     RETURNING id, user_id, event_type, payload, created_at, processed_at,
               attempts, last_error, next_attempt_at, failed_at`,
    [userId, eventType, JSON.stringify(payload)],
  );
  return rows[0];
}

/**
 * Claims up to `limit` due events for processing. The caller MUST be inside a
 * transaction: FOR UPDATE SKIP LOCKED is what lets two consumers run in
 * parallel without ever handing the same event to both.
 */
export async function claimDueEvents(limit = 100, client = pool) {
  const { rows } = await client.query(
    `SELECT id, user_id, event_type, payload, created_at, attempts
       FROM outbox_events
      WHERE processed_at IS NULL
        AND failed_at IS NULL
        AND next_attempt_at <= clock_timestamp()
      ORDER BY created_at, id
      LIMIT $1
      FOR UPDATE SKIP LOCKED`,
    [limit],
  );
  return rows;
}

export async function listUnprocessed(limit = 100, client = pool) {
  return claimDueEvents(limit, client);
}

export async function markProcessed(id, client = pool) {
  await client.query(
    `UPDATE outbox_events
        SET processed_at = clock_timestamp(), last_error = NULL
      WHERE id = $1`,
    [id],
  );
}

/**
 * Records a failed attempt. Backoff is attempts^2 * 10 s; at
 * OUTBOX_MAX_ATTEMPTS the event is dead-lettered (failed_at) so it stops
 * competing with healthy work.
 */
export async function markFailed(id, { attempts, lastError, maxAttempts }, client = pool) {
  const dead = attempts >= maxAttempts;
  await client.query(
    `UPDATE outbox_events
        SET attempts = $2,
            last_error = $3,
            failed_at = CASE WHEN $4::boolean THEN clock_timestamp() ELSE NULL END,
            next_attempt_at = CASE
              WHEN $4::boolean THEN next_attempt_at
              ELSE clock_timestamp() + make_interval(secs => ($2::int * $2::int * 10))
            END
      WHERE id = $1`,
    [id, attempts, lastError, dead],
  );
  return dead;
}

/** Backlog + health for the admin stats endpoint. */
export async function stats(client = pool) {
  const { rows } = await client.query(
    `SELECT
       count(*) FILTER (WHERE processed_at IS NULL AND failed_at IS NULL)::int AS pending,
       count(*) FILTER (WHERE processed_at IS NULL AND failed_at IS NOT NULL)::int AS failed,
       count(*) FILTER (WHERE processed_at IS NOT NULL)::int AS processed,
       EXTRACT(EPOCH FROM (now() - min(created_at) FILTER (
         WHERE processed_at IS NULL AND failed_at IS NULL
       )))::int AS oldest_pending_age_seconds,
       max(processed_at) AS last_processed_at,
       max(failed_at) AS last_failed_at
     FROM outbox_events`,
  );
  return rows[0] ?? {};
}

/** Retention: processed events older than the retention window are removed. */
export async function deleteProcessedOlderThanDays(days = OUTBOX_RETENTION_DAYS, client = pool) {
  const { rowCount } = await client.query(
    `DELETE FROM outbox_events
      WHERE processed_at IS NOT NULL
        AND processed_at < now() - make_interval(days => $1)`,
    [days],
  );
  return rowCount ?? 0;
}

/**
 * Retention for unprocessed events when no consumer is running yet (or when
 * events have outlived the unprocessed cap).
 */
export async function deleteUnprocessedOlderThanDays(
  days = OUTBOX_UNPROCESSED_RETENTION_DAYS,
  client = pool,
) {
  const { rowCount } = await client.query(
    `DELETE FROM outbox_events
      WHERE processed_at IS NULL
        AND created_at < now() - make_interval(days => $1)`,
    [days],
  );
  return rowCount ?? 0;
}
