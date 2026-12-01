import { Router } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import { requireRole } from '../middleware/requireRole.js';
import { adminChargesRouter } from './adminCharges.routes.js';
import { adminMarketRouter } from './adminMarket.routes.js';
import { adminTradingRouter } from './adminTrading.routes.js';
import { adminWalletRouter } from './adminWallet.routes.js';

/**
 * Administrator routes owned by the trading-core module.
 *
 * Paths stay exactly as they were in the source project so the admin panel and
 * the client code keep working unchanged:
 *
 *   /api/admin/market/*                     instrument catalogue + provider refresh
 *   /api/admin/users/:id/wallet*            wallet inspection + adjustment
 *   /api/admin/settings/initial-balance     starting balance for new accounts
 *   /api/admin/wallets/reconcile            wallet reconciliation report
 *   /api/admin/charges/*                    charge schedule lifecycle
 *   /api/admin/trading/*                    orders, trades, stats, config, match, reconcile
 *
 * Authentication and CSRF are applied by the facade before this router runs;
 * this router enforces the ADMIN role through the host's own guard, so the 403
 * shape and role model are the host's.
 */
const router = Router();

router.use(authenticate, requireRole('admin'));

router.use('/market', adminMarketRouter);
router.use(adminWalletRouter);
router.use(adminChargesRouter);
router.use(adminTradingRouter);

export { router as tradingCoreAdminRouter };
