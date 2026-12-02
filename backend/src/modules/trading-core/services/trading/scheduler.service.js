import cron from 'node-cron';
import { env } from '../../config/tradingConfig.js';
import { logger } from '../../config/logger.js';
import { runScheduledJob } from '../../jobs/runScheduledJob.js';
import { runExpiryPass, runMatchingPass } from './matching.service.js';
import { runOutboxRetentionPass } from './outboxRetention.service.js';

/**
 * Trading jobs (`trading-matching`, `trading-expiry`, `outbox-retention`).
 * Each pass takes its own PG advisory lock AND an in-process overlap guard,
 * so slow runs never stack up and failures never crash the API process.
 */
let tasks = [];
const running = new Set();

async function guarded(job, work) {
  if (running.has(job)) {
    logger.warn({ job }, 'Trading job still running; skipping overlap');
    return { skipped: true, reason: 'overlap' };
  }

  running.add(job);
  try {
    const result = await work();
    if (!result?.skipped) logger.info({ job, ...result }, 'Trading job finished');
    return result;
  } catch (error) {
    logger.error({ err: error, job }, 'Trading job failed');
    throw error;
  } finally {
    running.delete(job);
  }
}

export async function runMatchingJob() {
  return guarded('matching', () => runMatchingPass());
}

export async function runExpiryJob() {
  return guarded('expiry', () => runExpiryPass());
}

export async function runOutboxRetentionJob() {
  return guarded('outbox-retention', () => runOutboxRetentionPass());
}

/** Called from the facade at startup, never from tests. */
export function startTradingScheduler() {
  if (!env.ENABLE_SCHEDULER || env.isTest) {
    logger.info('Trading scheduler disabled');
    return;
  }

  const timezone = env.MARKET_TIMEZONE;

  tasks = [
    cron.schedule(
      '*/30 * * * * *',
      () => runScheduledJob({ name: 'trading-matching', fn: runMatchingJob }),
      { timezone },
    ),
    cron.schedule(
      '*/5 * * * *',
      () => runScheduledJob({ name: 'trading-expiry', fn: runExpiryJob }),
      { timezone },
    ),
    cron.schedule(
      '30 3 * * *',
      () => runScheduledJob({ name: 'outbox-retention', fn: runOutboxRetentionJob }),
      { timezone },
    ),
  ];

  logger.info(
    { timezone },
    'Trading scheduler started (matching 30s, expiry 5m, outbox-retention daily 03:30 IST)',
  );
}

export function stopTradingScheduler() {
  for (const task of tasks) {
    try {
      task.stop();
    } catch {
      /* ignore */
    }
  }
  tasks = [];
}

export async function stopTradingSchedulerAndWait(timeoutMs = 10000) {
  stopTradingScheduler();
  const start = Date.now();
  while (running.size > 0 && Date.now() - start < timeoutMs) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

/** Test/admin diagnostics: which jobs the current process has scheduled. */
export function tradingSchedulerState() {
  return { jobs: tasks.length, running: [...running] };
}
