import { Router } from 'express';
import {
  holdingByInstrumentHandler,
  listHoldingsHandler,
  portfolioAllocationHandler,
  portfolioAnalysisHandler,
  portfolioSummaryHandler,
} from '../controllers/portfolio.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { ensureWallet } from '../middleware/ensureWallet.js';
import { validate } from '../middleware/validate.js';
import {
  holdingByInstrumentParamsSchema,
  holdingsQuerySchema,
} from '../validation/trading.schemas.js';

export const portfolioRouter = Router();

portfolioRouter.use(authenticate, ensureWallet);

portfolioRouter.get('/holdings', validate({ query: holdingsQuerySchema }), listHoldingsHandler);
portfolioRouter.get(
  '/holdings/by-instrument/:instrumentId',
  validate({ params: holdingByInstrumentParamsSchema }),
  holdingByInstrumentHandler,
);
portfolioRouter.get('/summary', portfolioSummaryHandler);
portfolioRouter.get('/allocation', portfolioAllocationHandler);
portfolioRouter.get('/analysis', portfolioAnalysisHandler);
