import { Router } from 'express';
import { tradingCoreAdminRouter } from './admin.routes.js';
import { chargesRouter } from './charges.routes.js';
import { marketRouter } from './market.routes.js';
import { ordersRouter } from './orders.routes.js';
import { portfolioRouter } from './portfolio.routes.js';
import { positionsRouter } from './positions.routes.js';
import { tradesRouter } from './trades.routes.js';
import { tradingRouter } from './trading.routes.js';
import { walletRouter } from './wallet.routes.js';
import { watchlistsRouter } from './watchlist.routes.js';

/**
 * The module's route table, in one place.
 *
 * Paths are the source project's paths, unchanged, so the client work in a
 * later phase can call them as-is:
 *
 *   /api/market/*      /api/watchlists/*   /api/orders/*    /api/trading/config
 *   /api/portfolio/*   /api/positions/*    /api/trades/*    /api/wallet/*
 *   /api/charges/*     /api/admin/*
 *
 * `guard` is the host's `[authenticate, csrfGuard]` pair. It is applied per
 * prefix rather than to the whole router so that unknown `/api/*` paths still
 * reach the host's 404 handler instead of becoming 401s.
 *
 * Only the modules in the integration manifest are mounted: auth, users,
 * learning, quizzes, notifications, alerts, analytics, leaderboard and
 * achievements are NOT part of this module.
 *
 * @param {import('express').Router} router
 * @param {import('express').RequestHandler[]} guard
 */
export function mountTradingCoreRoutes(router, guard) {
  router.use('/market', ...guard, marketRouter);
  router.use('/wallet', ...guard, walletRouter);
  router.use('/charges', ...guard, chargesRouter);
  router.use('/orders', ...guard, ordersRouter);
  router.use('/portfolio', ...guard, portfolioRouter);
  router.use('/positions', ...guard, positionsRouter);
  router.use('/trades', ...guard, tradesRouter);
  router.use('/watchlists', ...guard, watchlistsRouter);
  router.use('/trading', ...guard, tradingRouter);
  router.use('/admin', ...guard, tradingCoreAdminRouter);
  return router;
}

/** Standalone router (used by the module's own tests). */
export const tradingCoreRouter = mountTradingCoreRoutes(Router(), []);
