import './loadEnv.js';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { getConfig } from '../config/env.js';
import { closePool } from '../modules/trading-core/db/pool.js';
import { initTradingCore } from '../modules/trading-core/index.js';
import { seedDefaultSchedule } from '../modules/trading-core/services/chargeSchedule.service.js';

/**
 * Idempotent bootstrap for the default equity-delivery charge schedule.
 * Safe to run repeatedly: only inserts v1 when no schedule exists yet.
 *
 *   npm run charges:seed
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

  const result = await seedDefaultSchedule();
  const verb = result.created ? 'Created' : 'Kept existing';
  console.log(
    `${verb} ${result.created ? '' : 'schedule '}v${result.version} (${result.status}, ${result.rules} rules).`,
  );
}

main()
  .catch((error) => {
    console.error('charges:seed failed:', error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePool();
  });
