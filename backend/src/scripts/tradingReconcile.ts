import './loadEnv.js';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { getConfig } from '../config/env.js';
import { closePool } from '../modules/trading-core/db/pool.js';
import { initTradingCore } from '../modules/trading-core/index.js';
import { reconcileTrading } from '../modules/trading-core/services/trading/tradingReconciliation.service.js';

/**
 * Reconciles the trading engine (orders, trades, holdings, positions,
 * net-worth invariant) and every wallet. Exits 1 on any mismatch.
 *
 *   npm run trading:reconcile
 */
async function main(): Promise<void> {
  const config = getConfig();
  initTradingCore({
    requireAuth: ((_req: Request, _res: Response, next: NextFunction) => next()) as unknown as RequestHandler,
    requireRole: (..._roles: Array<'USER' | 'ADMIN'>) =>
      ((_req: Request, _res: Response, next: NextFunction) => next()) as RequestHandler,
    requireCsrf: ((_req: Request, _res: Response, next: NextFunction) => next()) as unknown as RequestHandler,
    databaseUrl: config.databaseUrl,
  });

  const result = await reconcileTrading();

  if (result.ok) {
    console.log(
      `Trading reconciliation passed: ${result.checked.orders} order(s), ` +
        `${result.checked.trades} trade(s), ${result.checked.holdings} holding(s), ` +
        `${result.checked.wallets} wallet(s) checked.`,
    );
    console.log(
      `Net-worth invariant: ${result.checked.netWorthUsers} user(s) checked` +
        (result.checked.netWorthSkipped
          ? `, ${result.checked.netWorthSkipped} skipped (incomplete valuation / missing quotes).`
          : '.'),
    );
    return;
  }

  console.error(
    `Trading reconciliation FAILED: ${result.problems.length} problem(s) across ` +
      `${result.checked.orders} order(s), ${result.checked.trades} trade(s), ` +
      `${result.checked.holdings} holding(s) and ${result.checked.wallets} wallet(s).`,
  );
  for (const problem of result.problems.slice(0, 50)) {
    console.error(`- ${problem.type} ${JSON.stringify(problem)}`);
  }
  process.exitCode = 1;
}

main()
  .catch((error) => {
    console.error('Trading reconciliation could not run:', error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePool();
  });
