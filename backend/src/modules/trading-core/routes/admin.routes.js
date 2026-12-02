import { Router } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import { requireRole } from '../middleware/requireRole.js';
import { adminChargesRouter } from './adminCharges.routes.js';
import { adminMarketRouter } from './adminMarket.routes.js';
import { adminTradingRouter } from './adminTrading.routes.js';
import { adminWalletRouter } from './adminWallet.routes.js';

/**
 * Builds the admin router for the given set of enabled modules.
 *
 * @param {string[]} [enabledModules]
 */
export function buildAdminRouter(enabledModules) {
  const enabled = new Set(enabledModules ?? ['market', 'watchlist', 'wallet', 'charges', 'trading', 'portfolio']);
  const router = Router();
  router.use(authenticate, requireRole('admin'));

  if (enabled.has('market')) {
    router.use('/market', adminMarketRouter);
  }
  if (enabled.has('wallet')) {
    router.use(adminWalletRouter);
  }
  if (enabled.has('charges')) {
    router.use(adminChargesRouter);
  }
  if (enabled.has('trading')) {
    router.use(adminTradingRouter);
  }

  return router;
}

export const tradingCoreAdminRouter = buildAdminRouter([
  'market',
  'watchlist',
  'wallet',
  'charges',
  'trading',
  'portfolio',
]);