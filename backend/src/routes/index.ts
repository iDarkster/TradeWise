import type { Express } from "express";
import { getConfig } from "../config/env.js";
import { requireAuth, requireCsrf, requireRole } from "../middleware/auth.js";
import { createTradingCoreRouter } from "../modules/trading-core/index.js";
import { noCache } from "../middleware/noCache.js";
import { adminRouter } from "./admin.routes.js";
import { authRouter } from "./auth.routes.js";
import { learningRouter } from "./learning.routes.js";
import { meRouter } from "./me.routes.js";

/**
 * Route registration.
 *
 * Routes are unversioned and grouped by the resource they act on.
 * Sensitive route groups apply the noCache middleware to prevent
 * storing authentication, profile, and admin responses in caches.
 */
export function registerRoutes(app: Express): void {
  app.use("/api/auth", noCache, authRouter);
  app.use("/api/me", noCache, meRouter);
  app.use("/api/learning", noCache, learningRouter);
  app.use("/api/admin", noCache, adminRouter);

  // Trading-core module (market data, watchlists, orders, charges, trades,
  // positions, portfolio, wallet and their admin APIs). Mounted last so every
  // existing path above keeps winning; the module owns only its own prefixes
  // (/market, /wallet, /orders, /portfolio, /positions, /trades, /watchlists,
  // /charges, /trading, /admin/{market,charges,trading,wallets,settings}).
  app.use(
    "/api",
    noCache,
    createTradingCoreRouter({
      requireAuth,
      requireRole,
      requireCsrf,
      databaseUrl: getConfig().databaseUrl,
    }),
  );
}
