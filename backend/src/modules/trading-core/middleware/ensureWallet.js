import { getOrCreateWallet } from '../services/wallet.service.js';

/**
 * Ensures `trading.wallets` and its `INITIAL_CREDIT` ledger entry exist for
 * the authenticated user (`req.user.id`) before route handlers run.
 *
 * Common path performs one cheap SELECT (`findByUserId`). Creation runs in a
 * transaction guarded by `pg_advisory_xact_lock(hashtextextended('wallet-create:' || userId, 0))`
 * and never overwrites an existing wallet. Must run after `authenticate` so
 * unauthenticated or deactivated accounts are rejected before wallet creation.
 */
export function ensureWallet(req, _res, next) {
  const userId = req.user?.id;
  if (!userId) {
    next();
    return;
  }

  getOrCreateWallet(userId).then(() => next(), next);
}
