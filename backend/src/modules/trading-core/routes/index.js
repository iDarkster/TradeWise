import { Router } from 'express';
import { buildAdminRouter } from './admin.routes.js';
import { chargesRouter } from './charges.routes.js';
import { marketRouter } from './market.routes.js';
import { ordersRouter } from './orders.routes.js';
import { portfolioRouter } from './portfolio.routes.js';
import { positionsRouter } from './positions.routes.js';
import { tradesRouter } from './trades.routes.js';
import { tradingRouter } from './trading.routes.js';
import { walletRouter } from './wallet.routes.js';
import { watchlistsRouter } from './watchlist.routes.js';

const MODULE_ROUTERS = {
  market: [['/market', marketRouter]],
  watchlist: [['/watchlists', watchlistsRouter]],
  wallet: [['/wallet', walletRouter]],
  charges: [['/charges', chargesRouter]],
  trading: [
    ['/orders', ordersRouter],
    ['/trading', tradingRouter],
    ['/trades', tradesRouter],
    ['/positions', positionsRouter],
  ],
  portfolio: [['/portfolio', portfolioRouter]],
};

const ALL_MODULES = ['market', 'watchlist', 'wallet', 'charges', 'trading', 'portfolio'];

/**
 * Mounts only the enabled modules' routers.
 *
 * @param {import('express').Router} router
 * @param {import('express').RequestHandler[]} guard
 * @param {string[]} [enabledModules]
 */
export function mountTradingCoreRoutes(router, guard, enabledModules) {
  const enabled = new Set(enabledModules ?? ALL_MODULES);
  const mounted = new Set();

  for (const name of enabled) {
    const entries = MODULE_ROUTERS[name] ?? [];
    for (const [prefix, r] of entries) {
      if (mounted.has(prefix)) continue;
      router.use(prefix, ...guard, r);
      mounted.add(prefix);
    }
  }

  // Admin surface: mount /admin only if at least one admin-capable module is enabled.
  const adminCapable = ['market', 'wallet', 'charges', 'trading'].some((m) =>
    enabled.has(m),
  );
  if (adminCapable) {
    const adminRouter = buildAdminRouter([...enabled]);
    router.use('/admin', ...guard, adminRouter);
  }

  return router;
}

/** Standalone router (used by the module's own tests) — all modules. */
export const tradingCoreRouter = mountTradingCoreRoutes(
  Router(),
  [],
  ALL_MODULES,
);