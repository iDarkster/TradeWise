import { Router } from 'express';
import {
  estimateChargesHandler,
  getChargeScheduleHandler,
} from '../controllers/charges.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { ensureWallet } from '../middleware/ensureWallet.js';
import { chargeEstimateLimiter } from '../middleware/rateLimit.js';
import { validate } from '../middleware/validate.js';
import { estimateSchema } from '../validation/charge.schemas.js';

export const chargesRouter = Router();

chargesRouter.use(authenticate);

chargesRouter.get('/schedule', getChargeScheduleHandler);
chargesRouter.post(
  '/estimate',
  ensureWallet,
  chargeEstimateLimiter,
  validate(estimateSchema),
  estimateChargesHandler,
);
