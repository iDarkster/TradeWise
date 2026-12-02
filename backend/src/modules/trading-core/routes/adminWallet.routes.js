import { Router } from 'express';
import {
  adjustWalletHandler,
  getInitialBalanceHandler,
  getUserWalletHandler,
  getUserWalletTransactionsHandler,
  reconcileHandler,
  updateInitialBalanceHandler,
} from '../controllers/adminWallet.controller.js';
import { adminWalletAdjustLimiter } from '../middleware/rateLimit.js';
import { validate } from '../middleware/validate.js';
import { idParamSchema } from '../validation/common.schemas.js';
import {
  adjustWalletSchema,
  transactionsQuerySchema,
  updateInitialBalanceSchema,
} from '../validation/wallet.schemas.js';

/** Mounted inside the admin router, which already enforces authenticate + admin. */
export const adminWalletRouter = Router();

adminWalletRouter.get(
  '/users/:id/wallet',
  validate({ params: idParamSchema }),
  getUserWalletHandler,
);
adminWalletRouter.get(
  '/users/:id/wallet/transactions',
  validate({ params: idParamSchema, query: transactionsQuerySchema }),
  getUserWalletTransactionsHandler,
);
adminWalletRouter.post(
  '/users/:id/wallet/adjust',
  adminWalletAdjustLimiter,
  validate({ params: idParamSchema, body: adjustWalletSchema }),
  adjustWalletHandler,
);

adminWalletRouter.get('/settings/initial-balance', getInitialBalanceHandler);
adminWalletRouter.put(
  '/settings/initial-balance',
  validate(updateInitialBalanceSchema),
  updateInitialBalanceHandler,
);

adminWalletRouter.get('/wallets/reconcile', reconcileHandler);
