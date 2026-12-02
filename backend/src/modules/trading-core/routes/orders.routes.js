import { Router } from 'express';
import {
  cancelOrderHandler,
  getOrderHandler,
  listOrdersHandler,
  placeOrderHandler,
  previewOrderHandler,
} from '../controllers/orders.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { ensureWallet } from '../middleware/ensureWallet.js';
import { orderPlacementLimiter } from '../middleware/rateLimit.js';
import { validate } from '../middleware/validate.js';
import { idParamSchema } from '../validation/common.schemas.js';
import {
  ordersQuerySchema,
  placeOrderSchema,
  previewOrderSchema,
} from '../validation/trading.schemas.js';

export const ordersRouter = Router();

ordersRouter.use(authenticate, ensureWallet);

ordersRouter.post('/preview', validate(previewOrderSchema), previewOrderHandler);
ordersRouter.post('/', orderPlacementLimiter, validate(placeOrderSchema), placeOrderHandler);
ordersRouter.get('/', validate({ query: ordersQuerySchema }), listOrdersHandler);
ordersRouter.get('/:id', validate({ params: idParamSchema }), getOrderHandler);
ordersRouter.post('/:id/cancel', validate({ params: idParamSchema }), cancelOrderHandler);
