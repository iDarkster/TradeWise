import { Router } from 'express';
import {
  getBySymbolHandler,
  getChartHandler,
  getHistoryHandler,
  getIndicesHandler,
  getIndexBySymbolHandler,
  getInstrumentHandler,
  getInstrumentQuoteHandler,
  getMoversHandler,
  getQuotesHandler,
  getSectorsHandler,
  getStatusHandler,
  getStocksHandler,
  searchHandler,
} from '../controllers/market.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { marketLimiter } from '../middleware/rateLimit.js';
import { validate } from '../middleware/validate.js';
import {
  chartQuerySchema,
  historyQuerySchema,
  instrumentIdParamSchema,
  moversQuerySchema,
  quotesQuerySchema,
  searchQuerySchema,
  sectorsQuerySchema,
  stocksQuerySchema,
  symbolParamSchema,
  symbolParamsSchema,
} from '../validation/market.schemas.js';

export const marketRouter = Router();

marketRouter.use(authenticate, marketLimiter);

marketRouter.get('/status', getStatusHandler);
marketRouter.get('/indices', getIndicesHandler);
marketRouter.get(
  '/indices/:symbol',
  validate({ params: symbolParamSchema }),
  getIndexBySymbolHandler,
);
marketRouter.get('/search', validate({ query: searchQuerySchema }), searchHandler);
marketRouter.get('/movers', validate({ query: moversQuerySchema }), getMoversHandler);
marketRouter.get('/sectors', validate({ query: sectorsQuerySchema }), getSectorsHandler);
marketRouter.get('/stocks', validate({ query: stocksQuerySchema }), getStocksHandler);
marketRouter.get('/quotes', validate({ query: quotesQuerySchema }), getQuotesHandler);
marketRouter.get(
  '/instruments/by-symbol/:exchange/:symbol',
  validate({ params: symbolParamsSchema }),
  getBySymbolHandler,
);
marketRouter.get(
  '/instruments/:id',
  validate({ params: instrumentIdParamSchema }),
  getInstrumentHandler,
);
marketRouter.get(
  '/instruments/:id/quote',
  validate({ params: instrumentIdParamSchema }),
  getInstrumentQuoteHandler,
);
marketRouter.get(
  '/instruments/:id/chart',
  validate({ params: instrumentIdParamSchema, query: chartQuerySchema }),
  getChartHandler,
);
marketRouter.get(
  '/instruments/:id/history',
  validate({ params: instrumentIdParamSchema, query: historyQuerySchema }),
  getHistoryHandler,
);
