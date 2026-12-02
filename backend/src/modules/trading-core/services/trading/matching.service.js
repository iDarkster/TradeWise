import { logger } from '../../config/logger.js';
import { EXPIRY_MAX_ORDERS_PER_RUN, MATCHING_MAX_ORDERS_PER_RUN } from '../../config/trading.js';
import { withTransaction } from '../../db/pool.js';
import * as orders from '../../repositories/order.repository.js';
import { getQuotes } from '../marketData/quote.service.js';
import { withAdvisoryLock } from '../marketData/marketSync.service.js';
import { executeOrder, expireOrder } from './order.service.js';

/**
 * Matching and expiry workers.
 *
 * Each pass is bounded (at most N orders), runs under a PG advisory lock so two
 * instances never overlap, and processes every order in its OWN transaction so
 * one failing order cannot roll back or block the rest.
 */
export const TRADING_LOCK_KEYS = Object.freeze({
  matching: 720_001,
  expiry: 720_002,
});

/** Last run per job, surfaced by the admin stats endpoint. */
const lastRuns = { matching: null, expiry: null };

export function getTradingJobState() {
  return { matching: lastRuns.matching, expiry: lastRuns.expiry };
}

function recordRun(job, result) {
  lastRuns[job] = { at: new Date().toISOString(), ...result };
  return result;
}

/**
 * Executes pending orders whose instrument quote allows a fill right now.
 * Quotes for every instrument in the batch come from ONE batched call.
 */
export async function runMatchingPass({
  limit = MATCHING_MAX_ORDERS_PER_RUN,
  now = new Date(),
} = {}) {
  const outcome = await withAdvisoryLock(TRADING_LOCK_KEYS.matching, async () => {
    const batch = await orders.listPendingBatch(limit);
    if (batch.length === 0) {
      return { ordersSeen: 0, executed: 0, stillPending: 0, rejected: 0, failed: 0 };
    }

    const instrumentIds = [...new Set(batch.map((row) => row.instrument_id))];
    let quotesById = new Map();

    try {
      const quoteList = await getQuotes(instrumentIds, { now });
      quotesById = new Map(quoteList.map((quote) => [quote.instrumentId, quote]));
    } catch (error) {
      // Without quotes nothing can fill; the orders stay pending for the next
      // run instead of being rejected.
      logger.warn(
        { err: error, instrumentCount: instrumentIds.length },
        'Matching run could not load quotes; leaving orders pending',
      );
    }

    let executed = 0;
    let stillPending = 0;
    let rejected = 0;
    let failed = 0;

    for (const row of batch) {
      try {
        const result = await withTransaction(async (client) => {
          const order = await orders.claimPendingById(row.id, client);
          if (!order) return { outcome: 'gone' };
          return executeOrder(client, order.id, quotesById.get(order.instrument_id) ?? null, {
            now,
          });
        });

        if (result.outcome === 'gone') continue;
        if (result.executed) executed += 1;
        else if (
          result.reason === 'RESERVE_SHORTFALL' ||
          result.reason === 'PROCEEDS_BELOW_CHARGES'
        ) {
          rejected += 1;
        } else stillPending += 1;
      } catch (error) {
        failed += 1;
        logger.error({ err: error, orderId: row.id }, 'Matching an order failed');
      }
    }

    return {
      ordersSeen: batch.length,
      executed,
      stillPending,
      rejected,
      failed,
    };
  });

  if (outcome.skipped) {
    logger.info('Matching pass skipped: advisory lock held by another instance');
    return recordRun('matching', { skipped: true });
  }
  return recordRun('matching', { skipped: false, ...outcome.result });
}

/** Cancels pending orders whose validity window has closed. */
export async function runExpiryPass({ limit = EXPIRY_MAX_ORDERS_PER_RUN, now = new Date() } = {}) {
  const outcome = await withAdvisoryLock(TRADING_LOCK_KEYS.expiry, async () => {
    const ids = await orders.findExpired(limit);
    let expired = 0;
    let failed = 0;

    for (const id of ids) {
      try {
        const result = await expireOrder({ orderId: id, now });
        if (result) expired += 1;
      } catch (error) {
        failed += 1;
        logger.error({ err: error, orderId: id }, 'Expiring an order failed');
      }
    }

    return { ordersSeen: ids.length, expired, failed };
  });

  if (outcome.skipped) {
    logger.info('Expiry pass skipped: advisory lock held by another instance');
    return recordRun('expiry', { skipped: true });
  }
  return recordRun('expiry', { skipped: false, ...outcome.result });
}
