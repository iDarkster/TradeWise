import { logger } from '../../config/logger.js';
import { pool } from '../../db/pool.js';
import * as instruments from '../../repositories/instrument.repository.js';
import * as priceHistory from '../../repositories/priceHistory.repository.js';
import * as syncLog from '../../repositories/syncLog.repository.js';
import { getMarketDataProvider } from './providers/index.js';
import { refreshInstruments } from './quote.service.js';
import { persistDailyCandles } from './chart.service.js';
import { syncInstrumentProfile } from './profileSync.service.js';

const JOB_NAMES = { quotes: 'quotes', history: 'history', profiles: 'profiles' };

async function runLogged(job, work) {
  const logId = await syncLog.start(job);
  const startedAt = Date.now();

  try {
    const details = await work();
    const status = details.failed > 0 ? (details.ok > 0 ? 'partial' : 'failed') : 'success';
    await syncLog.finish(logId, { status, details });
    logger.info({ job, ...details, durationMs: Date.now() - startedAt }, 'Market sync finished');
    return { status, details };
  } catch (error) {
    logger.error({ err: error, job }, 'Market sync failed');
    await syncLog.finish(logId, {
      status: 'failed',
      error: error.message?.slice(0, 500) ?? 'Unknown error',
    });
    throw error;
  }
}

async function syncQuotes(instrumentRows) {
  const result = await refreshInstruments(instrumentRows);
  return {
    total: instrumentRows.length,
    ok: result.ok,
    failed: result.failed,
  };
}

async function syncHistory(instrumentRows) {
  const provider = getMarketDataProvider();
  let ok = 0;
  let failed = 0;

  for (const instrument of instrumentRows) {
    try {
      const chart = await provider.getChart(instrument.provider_symbol, {
        range: '1Y',
        interval: '1d',
      });
      await persistDailyCandles(instrument.id, chart, chart.source);
      ok += 1;
    } catch (error) {
      failed += 1;
      logger.warn(
        { err: error, instrumentId: instrument.id, symbol: instrument.symbol },
        'History sync failed for instrument',
      );
    }
  }

  return { total: instrumentRows.length, ok, failed };
}

async function syncProfiles(instrumentRows) {
  let ok = 0;
  let failed = 0;

  for (const instrument of instrumentRows) {
    const updated = await syncInstrumentProfile(instrument);
    if (updated) ok += 1;
    else failed += 1;
  }

  return { total: instrumentRows.length, ok, failed };
}

/** Runs a full sync job and records it in market_sync_log. */
export async function runMarketSync(scope) {
  const job = JOB_NAMES[scope];
  if (!job) {
    throw new Error(`Unknown market sync scope: ${scope}`);
  }

  return runLogged(job, async () => {
    const active = await instruments.listActive();
    if (scope === 'quotes') return syncQuotes(active);
    if (scope === 'history') return syncHistory(active);
    return syncProfiles(active);
  });
}

/** Admin refresh: one instrument or all active, logged as admin_refresh. */
export async function runAdminRefresh({ scope, instrumentId = null }) {
  return runLogged('admin_refresh', async () => {
    const rows = instrumentId
      ? [await instruments.findById(instrumentId)].filter((row) => row && row.is_active)
      : await instruments.listActive();

    if (instrumentId && rows.length === 0) {
      return { total: 0, ok: 0, failed: 0, scope };
    }

    if (scope === 'quotes') {
      const result = await syncQuotes(rows);
      return { scope, ...result };
    }
    if (scope === 'history') {
      const result = await syncHistory(rows);
      return { scope, ...result };
    }
    const result = await syncProfiles(rows);
    return { scope, ...result };
  });
}

/** Newest daily candle across the table, used by the startup catch-up. */
export async function newestHistoryDate() {
  return priceHistory.newestTradeDate();
}

/** Advisory-lock helper so multiple instances never run the same job. */
export async function withAdvisoryLock(key, fn) {
  const client = await pool.connect();
  try {
    const { rows } = await client.query('SELECT pg_try_advisory_lock($1) AS locked', [key]);
    if (!rows[0]?.locked) return { skipped: true };

    try {
      return { skipped: false, result: await fn() };
    } finally {
      await client.query('SELECT pg_advisory_unlock($1)', [key]).catch(() => {});
    }
  } finally {
    client.release();
  }
}
