import { Router } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import { ensureWallet } from '../middleware/ensureWallet.js';
import { validate } from '../middleware/validate.js';
import { getWalletHandler, listTransactionsHandler } from '../controllers/wallet.controller.js';
import { transactionsQuerySchema } from '../validation/wallet.schemas.js';

export const walletRouter = Router();

walletRouter.use(authenticate, ensureWallet);

walletRouter.get('/', getWalletHandler);
walletRouter.get(
  '/transactions',
  validate({ query: transactionsQuerySchema }),
  listTransactionsHandler,
);
