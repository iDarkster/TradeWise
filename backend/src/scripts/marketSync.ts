import './loadEnv.js';
import { getConfig } from '../config/env.js';
import type { Request, Response, NextFunction, RequestHandler } from 'express';
import { initTradingCore } from '../modules/trading-core/index.js';
import { closePool } from '../modules/trading-core/db/pool.js';
import { runMarketSync } from '../modules/trading-core/services/marketData/marketSync.service.js';

async function main(): Promise<void> {
  const config = getConfig();
  initTradingCore({
    requireAuth: ((req: Request, res: Response, next: NextFunction) => next()) as unknown as RequestHandler,
    requireRole: (..._roles: Array<'USER' | 'ADMIN'>) => ((req: Request, res: Response, next: NextFunction) => next()) as RequestHandler,
    requireCsrf: ((req: Request, res: Response, next: NextFunction) => next()) as unknown as RequestHandler,
    databaseUrl: config.databaseUrl,
  });
  const args = process.argv.slice(2);
  const scopeArg = args.find((a) => a.startsWith('--'))?.replace(/^--/, '') ?? '';
  const scopes = scopeArg ? [scopeArg] : [];

  if (scopes.length === 0) {
    console.error('Usage: market:sync -- --quotes | --history | --profiles');
    process.exitCode = 1;
    return;
  }

  const map: Record<string, 'quotes' | 'history' | 'profiles'> = {
    quotes: 'quotes',
    history: 'history',
    profiles: 'profiles',
  };

  for (const s of scopes) {
    const scope = map[s];
    if (!scope) {
      console.error(`Unknown scope "${s}". Use --quotes, --history or --profiles.`);
      process.exitCode = 1;
      continue;
    }
    console.log(`Running sync: ${scope}`);
    const result = await runMarketSync(scope);
    console.log(JSON.stringify(result.details ?? result));
  }
}

main()
  .catch((error) => {
    console.error('Market sync failed:', error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePool();
  });