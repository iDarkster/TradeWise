import { Router } from 'express';
import {
  addWatchlistItemHandler,
  createWatchlistHandler,
  deleteWatchlistHandler,
  getMembershipHandler,
  getWatchlistItemsHandler,
  listWatchlistsHandler,
  removeWatchlistItemHandler,
  renameWatchlistHandler,
} from '../controllers/watchlist.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { ensureWallet } from '../middleware/ensureWallet.js';
import { watchlistWriteLimiter } from '../middleware/rateLimit.js';
import { validate } from '../middleware/validate.js';
import {
  addWatchlistItemSchema,
  createWatchlistSchema,
  renameWatchlistSchema,
  watchlistIdParamSchema,
  watchlistItemParamsSchema,
  watchlistItemsQuerySchema,
  watchlistMembershipQuerySchema,
} from '../validation/watchlist.schemas.js';

export const watchlistsRouter = Router();

watchlistsRouter.use(authenticate, ensureWallet);

watchlistsRouter.get('/', listWatchlistsHandler);
watchlistsRouter.get(
  '/membership',
  validate({ query: watchlistMembershipQuerySchema }),
  getMembershipHandler,
);

watchlistsRouter.post(
  '/',
  watchlistWriteLimiter,
  validate(createWatchlistSchema),
  createWatchlistHandler,
);

watchlistsRouter.patch(
  '/:id',
  watchlistWriteLimiter,
  validate({ params: watchlistIdParamSchema, body: renameWatchlistSchema }),
  renameWatchlistHandler,
);

watchlistsRouter.delete(
  '/:id',
  watchlistWriteLimiter,
  validate({ params: watchlistIdParamSchema }),
  deleteWatchlistHandler,
);

watchlistsRouter.get(
  '/:id/items',
  validate({ params: watchlistIdParamSchema, query: watchlistItemsQuerySchema }),
  getWatchlistItemsHandler,
);

watchlistsRouter.post(
  '/:id/items',
  watchlistWriteLimiter,
  validate({ params: watchlistIdParamSchema, body: addWatchlistItemSchema }),
  addWatchlistItemHandler,
);

watchlistsRouter.delete(
  '/:id/items/:instrumentId',
  watchlistWriteLimiter,
  validate({ params: watchlistItemParamsSchema }),
  removeWatchlistItemHandler,
);
