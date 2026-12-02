import cron from 'node-cron';
import { env } from '../../config/tradingConfig.js';
import { logger } from '../../config/logger.js';
import { runScheduledJob } from '../../jobs/runScheduledJob.js';
import * as quotes from '../../repositories/quote.repository.js';
import { getMarketStatus } from './marketClock.service.js';
import { newestHistoryDate, runMarketSync, withAdvisoryLock } from './marketSync.service.js';

const LOCK_KEYS = { quotes: 710_001, history: 710_002, profiles: 710_003 };
const IST_DATE = new Intl.DateTimeFormat('en-CA', {
  timeZone: env.MARKET_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
const IST_WEEKDAY = new Intl.DateTimeFormat('en-GB', {
  timeZone: env.MARKET_TIMEZONE,
  weekday: 'short',
});

let tasks = [];
const running = new Set();

function lastExpectedTradingDay(now = new Date()) {
  let cursor = now;
  for (let index = 0; index < 7; index += 1) {
    const weekday = IST_WEEKDAY.format(cursor);
    if (weekday !== 'Sat' && weekday !== 'Sun') return IST_DATE.format(cursor);
    cursor = new Date(cursor.getTime() - 24 * 60 * 60 * 1000);
  }
  return IST_DATE.format(now);
}

async function guarded(job, work) {
  if (running.has(job)) {
    logger.warn({ job }, 'Market job still running; skipping overlap');
    return;
  }

  running.add(job);
  try {
    const outcome = await withAdvisoryLock(LOCK_KEYS[job], work);
    if (outcome && outcome.skipped) {
      logger.info({ job }, 'Market job skipped: advisory lock held by another instance');
    }
  } catch (error) {
    logger.error({ err: error, job }, 'Scheduled market job failed');
  } finally {
    running.delete(job);
  }
}

export async function runQuotesJob() {
  return guarded('quotes', async () => {
    const status = getMarketStatus();
    if (!status.isOpen) {
      const stats = await quotes.freshnessStats();
      if (stats && stats.total > 0 && stats.fresh >= stats.total) {
        logger.info({ job: 'quotes' }, 'Market closed and quotes fresh; skipping quote sync');
        return { skipped: true, reason: 'closed-and-fresh' };
      }
    }
    return runMarketSync('quotes');
  });
}

export async function runHistoryJob() {
  return guarded('history', () => runMarketSync('history'));
}

export async function runProfilesJob() {
  return guarded('profiles', () => runMarketSync('profiles'));
}

async function catchUpHistory() {
  try {
    const newest = await newestHistoryDate();
    const expected = lastExpectedTradingDay();
    const newestString = newest ? String(newest).slice(0, 10) : null;

    if (!newestString || newestString < expected) {
      logger.info({ newest: newestString, expected }, 'Market history catch-up starting');
      await runHistoryJob();
    }
  } catch (error) {
    logger.warn({ err: error }, 'Market history catch-up check failed');
  }
}

export function startScheduler() {
  if (!env.ENABLE_SCHEDULER || env.isTest) {
    logger.info('Market data scheduler disabled');
    return;
  }

  const timezone = env.MARKET_TIMEZONE;

  tasks = [
    cron.schedule('* * * * *', () => runScheduledJob({ name: 'market-quotes', fn: runQuotesJob }), {
      timezone,
    }),
    cron.schedule(
      '15 16 * * 1-5',
      () => runScheduledJob({ name: 'market-history', fn: runHistoryJob }),
      { timezone },
    ),
    cron.schedule(
      '0 3 * * 0',
      () => runScheduledJob({ name: 'market-profiles', fn: runProfilesJob }),
      { timezone },
    ),
  ];

  logger.info({ timezone }, 'Market data scheduler started');

  const timer = setTimeout(catchUpHistory, 3000);
  timer.unref?.();
}

export function stopScheduler() {
  for (const task of tasks) {
    try {
      task.stop();
    } catch {
      /* ignore */
    }
  }
  tasks = [];
}

export async function stopSchedulerAndWait(timeoutMs = 10000) {
  stopScheduler();
  const start = Date.now();
  while (running.size > 0 && Date.now() - start < timeoutMs) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

export function schedulerRunningCount() {
  return running.size;
}