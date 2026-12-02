import { env } from '../../config/tradingConfig.js';
import { logger } from '../../config/logger.js';
import * as outbox from '../../repositories/outbox.repository.js';
import { withAdvisoryLock } from '../marketData/marketSync.service.js';

export const OUTBOX_RETENTION_LOCK_KEY = 720_003;

/**
 * Deletes aged `trading.outbox_events` rows under a PG advisory lock:
 *   1. processed (`processed_at IS NOT NULL`) older than `OUTBOX_RETENTION_DAYS` (default 30)
 *   2. unprocessed (`processed_at IS NULL`) older than `OUTBOX_UNPROCESSED_RETENTION_DAYS` (default 90),
 *      logged at `warn` with the deleted count because no consumer runs yet.
 */
export async function runOutboxRetentionPass({
  processedDays = env.OUTBOX_RETENTION_DAYS,
  unprocessedDays = env.OUTBOX_UNPROCESSED_RETENTION_DAYS,
  log = logger,
} = {}) {
  const outcome = await withAdvisoryLock(OUTBOX_RETENTION_LOCK_KEY, async () => {
    const processedDeleted = await outbox.deleteProcessedOlderThanDays(processedDays);
    const unprocessedDeleted = await outbox.deleteUnprocessedOlderThanDays(unprocessedDays);

    if (unprocessedDeleted > 0) {
      log.warn(
        { unprocessedDeleted, unprocessedDays },
        'Outbox retention deleted unprocessed outbox events',
      );
    }

    return {
      processedDeleted,
      unprocessedDeleted,
      totalDeleted: processedDeleted + unprocessedDeleted,
    };
  });

  if (outcome.skipped) {
    log.info('Outbox retention pass skipped: advisory lock held by another instance');
    return { skipped: true, reason: 'locked' };
  }

  return { skipped: false, ...outcome.result };
}
