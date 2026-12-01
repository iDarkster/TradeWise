import { Router } from 'express';
import {
  getConfigHandler,
  listOrdersHandler,
  listTradesHandler,
  matchHandler,
  orderDetailHandler,
  reconcileHandler,
  statsHandler,
  updateConfigHandler,
} from '../controllers/adminTrading.controller.js';
import { validate } from '../middleware/validate.js';
import { adminTradesQuerySchema, orderIdParamSchema } from '../validation/common.schemas.js';
import { adminOrdersQuerySchema, tradingConfigSchema } from '../validation/trading.schemas.js';

/** Mounted inside the admin router (authenticate + admin already enforced). */
export const adminTradingRouter = Router();

adminTradingRouter.get(
  '/trading/orders',
  validate({ query: adminOrdersQuerySchema }),
  listOrdersHandler,
);
adminTradingRouter.get(
  '/trading/orders/:id',
  validate({ params: orderIdParamSchema }),
  orderDetailHandler,
);
adminTradingRouter.get(
  '/trading/trades',
  validate({ query: adminTradesQuerySchema }),
  listTradesHandler,
);
adminTradingRouter.get('/trading/stats', statsHandler);
adminTradingRouter.get('/trading/config', getConfigHandler);
adminTradingRouter.put('/trading/config', validate(tradingConfigSchema), updateConfigHandler);
adminTradingRouter.post('/trading/match', matchHandler);
adminTradingRouter.post('/trading/reconcile', reconcileHandler);
