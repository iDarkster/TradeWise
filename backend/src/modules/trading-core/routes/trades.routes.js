import { Router } from 'express';
import {
  exportTradesHandler,
  getTradeHandler,
  listTradesHandler,
} from '../controllers/trades.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { ensureWallet } from '../middleware/ensureWallet.js';
import { tradesExportLimiter } from '../middleware/rateLimit.js';
import { validate } from '../middleware/validate.js';
import { idParamSchema } from '../validation/common.schemas.js';
import { tradesExportQuerySchema, tradesQuerySchema } from '../validation/trading.schemas.js';

export const tradesRouter = Router();

tradesRouter.use(authenticate, ensureWallet);

tradesRouter.get('/', validate({ query: tradesQuerySchema }), listTradesHandler);
tradesRouter.get(
  '/export',
  tradesExportLimiter,
  validate({ query: tradesExportQuerySchema }),
  exportTradesHandler,
);
tradesRouter.get('/:id', validate({ params: idParamSchema }), getTradeHandler);
