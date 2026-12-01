import { Router } from 'express';
import {
  createInstrumentHandler,
  listInstrumentsHandler,
  marketStatusHandler,
  refreshHandler,
  updateInstrumentHandler,
} from '../controllers/adminMarket.controller.js';
import { validate } from '../middleware/validate.js';
import {
  adminListQuerySchema,
  adminRefreshSchema,
  createInstrumentSchema,
  instrumentIdParamSchema,
  updateInstrumentSchema,
} from '../validation/market.schemas.js';

export const adminMarketRouter = Router();

adminMarketRouter.get(
  '/instruments',
  validate({ query: adminListQuerySchema }),
  listInstrumentsHandler,
);
adminMarketRouter.post('/instruments', validate(createInstrumentSchema), createInstrumentHandler);
adminMarketRouter.patch(
  '/instruments/:id',
  validate({ params: instrumentIdParamSchema, body: updateInstrumentSchema }),
  updateInstrumentHandler,
);
adminMarketRouter.post('/refresh', validate(adminRefreshSchema), refreshHandler);
adminMarketRouter.get('/status', marketStatusHandler);
