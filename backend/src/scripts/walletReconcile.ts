import './loadEnv.js';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { getConfig } from '../config/env.js';
import { closePool } from '../modules/trading-core/db/pool.js';
import { initTradingCore } from '../modules/trading-core/index.js';
import { reconcileWallets } from '../modules/trading-core/services/walletReconciliation.service.js';

/**
 * Reconciles every wallet against its append-only ledger.
 * Exits with code 1 when any problem is found, 0 when everything balances.
 *
 *   npm run wallet:reconcile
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

  const result = await reconcileWallets();

  if (result.ok) {
    console.log(`Wallet reconciliation passed: ${result.walletsChecked} wallet(s) checked.`);
    return;
  }

  console.error(
    `Wallet reconciliation FAILED: ${result.problems.length} problem(s) across ` +
      `${result.walletsChecked} wallet(s).`,
  );
  for (const problem of result.problems.slice(0, 50)) {
    console.error(`- ${problem.type} wallet=${problem.walletId} ${JSON.stringify(problem)}`);
  }
  process.exitCode = 1;
}

main()
  .catch((error) => {
    console.error('Wallet reconciliation could not run:', error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePool();
  });
