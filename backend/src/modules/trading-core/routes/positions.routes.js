import { Router } from 'express';
import {
  getPositionHandler,
  listPositionsHandler,
  positionsSummaryHandler,
} from '../controllers/positions.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { ensureWallet } from '../middleware/ensureWallet.js';
import { validate } from '../middleware/validate.js';
import { idParamSchema } from '../validation/common.schemas.js';
import { positionsQuerySchema } from '../validation/trading.schemas.js';

export const positionsRouter = Router();

positionsRouter.use(authenticate, ensureWallet);

positionsRouter.get('/', validate({ query: positionsQuerySchema }), listPositionsHandler);
positionsRouter.get('/summary', positionsSummaryHandler);
positionsRouter.get('/:id', validate({ params: idParamSchema }), getPositionHandler);
