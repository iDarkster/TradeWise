import './loadEnv.js';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { getConfig } from '../config/env.js';
import { closePool } from '../modules/trading-core/db/pool.js';
import { initTradingCore } from '../modules/trading-core/index.js';
import { backfillWallets } from '../modules/trading-core/services/wallet.service.js';

/**
 * Creates a wallet + INITIAL_CREDIT entry for every user that lacks one.
 * Idempotent: running it twice creates nothing the second time.
 *
 *   npm run wallet:backfill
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

  const result = await backfillWallets();
  console.log(
    `Wallet backfill: checked ${result.usersChecked} user(s), ` +
      `created ${result.walletsCreated} wallet(s), skipped ${result.walletsSkipped}.`,
  );
}

main()
  .catch((error) => {
    console.error('Wallet backfill failed:', error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePool();
  });
