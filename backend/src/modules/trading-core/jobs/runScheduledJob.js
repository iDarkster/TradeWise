import { logger } from '../config/logger.js';
import { SCHEDULER_JOB_BY_NAME } from '../config/schedulerJobs.js';
import { pool } from '../db/pool.js';

const running = new Set();
const MAX_ERROR_LENGTH = 300;

function truncateError(error) {
  const message = typeof error === 'string' ? error : (error?.message ?? 'Job failed');
  return message.replace(/\s+/g, ' ').trim().slice(0, MAX_ERROR_LENGTH);
}

export function summariseDetails(result) {
  if (!result || typeof result !== 'object') return {};
  const details = {};
  for (const [key, value] of Object.entries(result)) {
    if (typeof value === 'number' && Number.isFinite(value)) details[key] = value;
  }
  return details;
}

const COLUMNS = `job_name, expected_interval_seconds, last_started_at, last_finished_at,
  last_success_at, last_status, last_duration_ms, last_details, last_error,
  run_count, failure_count, consecutive_failures, updated_at`;

async function readRow(name) {
  const { rows } = await pool.query(`SELECT ${COLUMNS} FROM scheduler_job_status WHERE job_name = $1`, [name]);
  return rows[0] ?? null;
}

async function restoreRow(name, row) {
  if (!row) {
    await pool.query('DELETE FROM scheduler_job_status WHERE job_name = $1', [name]);
    return;
  }
  await pool.query(
    `UPDATE scheduler_job_status
        SET expected_interval_seconds = $2,
            last_started_at = $3,
            last_finished_at = $4,
            last_success_at = $5,
            last_status = $6,
            last_duration_ms = $7,
            last_details = $8::jsonb,
            last_error = $9,
            run_count = $10,
            failure_count = $11,
            consecutive_failures = $12,
            updated_at = $13
      WHERE job_name = $1`,
    [
      name,
      row.expected_interval_seconds,
      row.last_started_at,
      row.last_finished_at,
      row.last_success_at,
      row.last_status,
      row.last_duration_ms,
      JSON.stringify(row.last_details ?? {}),
      row.last_error,
      row.run_count,
      row.failure_count,
      row.consecutive_failures,
      row.updated_at,
    ],
  );
}

export async function runScheduledJob({ name, fn, log = logger }) {
  const definition = SCHEDULER_JOB_BY_NAME[name];
  if (!definition) {
    log.error({ job: name }, 'Unknown scheduled job name');
    return { skipped: true, reason: 'unknown-job' };
  }

  if (running.has(name)) {
    log.warn({ job: name }, 'Scheduled job still running; skipping overlap');
    return { skipped: true, reason: 'overlap' };
  }

  running.add(name);
  let previous = null;
  let started = false;
  try {
    previous = await readRow(name);

    await pool.query(
      `INSERT INTO scheduler_job_status (
         job_name, expected_interval_seconds, last_started_at, last_status,
         last_details, run_count, failure_count, consecutive_failures, updated_at
       )
       VALUES ($1, $2, now(), 'running', '{}'::jsonb, 1, 0, 0, now())
       ON CONFLICT (job_name) DO UPDATE
         SET expected_interval_seconds = EXCLUDED.expected_interval_seconds,
             last_started_at = now(),
             last_status = 'running',
             last_details = '{}'::jsonb,
             last_error = NULL,
             run_count = scheduler_job_status.run_count + 1,
             updated_at = now()`,
      [name, definition.expectedIntervalSeconds],
    );
    started = true;

    const startedAt = Date.now();
    const result = await fn();
    const durationMs = Date.now() - startedAt;

    if (result?.skipped) {
      await restoreRow(name, previous);
      log.info({ job: name, reason: result.reason ?? 'skipped' }, 'Scheduled job skipped');
      return result;
    }

    await pool.query(
      `UPDATE scheduler_job_status
          SET last_finished_at = now(),
              last_success_at = now(),
              last_status = 'success',
              last_duration_ms = $2,
              last_details = $3::jsonb,
              last_error = NULL,
              consecutive_failures = 0,
              updated_at = now()
        WHERE job_name = $1`,
      [name, durationMs, JSON.stringify(summariseDetails(result))],
    );

    return result;
  } catch (error) {
    const message = truncateError(error);
    try {
      if (started) {
        await pool.query(
          `UPDATE scheduler_job_status
              SET last_finished_at = now(),
                  last_status = 'failed',
                  last_duration_ms = GREATEST(0, EXTRACT(EPOCH FROM (now() - last_started_at)) * 1000)::int,
                  last_error = $2,
                  failure_count = failure_count + 1,
                  consecutive_failures = consecutive_failures + 1,
                  updated_at = now()
            WHERE job_name = $1`,
          [name, message],
        );
      }
    } catch (writeError) {
      logger.error({ err: writeError, job: name }, 'Failed to record scheduled job failure');
    }
    logger.error({ job: name, err: error }, 'Scheduled job failed');
    return { failed: true, error: message };
  } finally {
    running.delete(name);
  }
}

export function resetScheduledJobGuards() {
  running.clear();
}