import './loadEnv.js';
import { getConfig } from '../config/env.js';
import type { Request, Response, NextFunction, RequestHandler } from 'express';
import { initTradingCore } from '../modules/trading-core/index.js';
import { closePool } from '../modules/trading-core/db/pool.js';
import * as instruments from '../modules/trading-core/repositories/instrument.repository.js';
import { getMarketDataProvider } from '../modules/trading-core/services/marketData/providers/index.js';
import { runMarketSync } from '../modules/trading-core/services/marketData/marketSync.service.js';
import { universe } from '../modules/trading-core/config/marketUniverse.js';

async function main(): Promise<void> {
  const config = getConfig();
  initTradingCore({
    requireAuth: ((req: Request, res: Response, next: NextFunction) => next()) as unknown as RequestHandler,
    requireRole: (..._roles: Array<'USER' | 'ADMIN'>) => ((req: Request, res: Response, next: NextFunction) => next()) as RequestHandler,
    requireCsrf: ((req: Request, res: Response, next: NextFunction) => next()) as unknown as RequestHandler,
    databaseUrl: config.databaseUrl,
  });
  if (config.nodeEnv === 'production') {
    const providerName = (process.env.MARKET_DATA_PROVIDER ?? '').toLowerCase();
    if (providerName === 'mock' || providerName === 'fixture') {
      console.error('Refusing to run market:seed with the mock provider in production.');
      process.exitCode = 1;
      return;
    }
  }

  const provider = getMarketDataProvider();
  if (provider.name === 'mock' && config.nodeEnv === 'production') {
    console.error('Refusing to run market:seed with the mock provider in production.');
    process.exitCode = 1;
    return;
  }

  const entries = universe();
  let inserted = 0;
  let existing = 0;
  const skipped: { symbol: string; reason: string }[] = [];

  console.log(`Seeding ${entries.length} instruments via provider "${provider.name}"...`);

  for (const entry of entries) {
    const current = await instruments.findByProviderSymbol(entry.providerSymbol);
    if (current) {
      if (!current.logo_url && entry.logoUrl) {
        await instruments.setLogoUrl(current.id, entry.logoUrl);
      }
      existing += 1;
      continue;
    }

    try {
      const validation = await provider.validateSymbol(entry.providerSymbol);
      if (!validation.valid) {
        skipped.push({ symbol: entry.symbol, reason: 'not found at provider' });
        console.warn(`  skip ${entry.symbol}: not found at provider`);
        continue;
      }

      const row = await instruments.create({
        exchange: entry.exchange,
        symbol: entry.symbol,
        providerSymbol: entry.providerSymbol,
        instrumentType: entry.instrumentType,
        logoUrl: entry.logoUrl ?? null,
      });
      inserted += 1;
      console.log(`  added ${row.symbol} (${row.provider_symbol})`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      skipped.push({ symbol: entry.symbol, reason: message });
      console.warn(`  skip ${entry.symbol}: ${message}`);
    }
  }

  if (inserted > 0) {
    console.log('\nSyncing profiles...');
    console.log(JSON.stringify((await runMarketSync('profiles')).details ?? {}));
    console.log('Syncing quotes...');
    console.log(JSON.stringify((await runMarketSync('quotes')).details ?? {}));
    console.log('Syncing 1y history (this can take a minute)...');
    console.log(JSON.stringify((await runMarketSync('history')).details ?? {}));
  } else {
    console.log('No new instruments; skipping provider sync.');
  }

  console.log(`\nDone. inserted=${inserted} existing=${existing} skipped=${skipped.length}`);
  if (skipped.length > 0) {
    console.log('Skipped symbols:');
    for (const item of skipped) console.log(`  - ${item.symbol}: ${item.reason}`);
  }
}

main()
  .catch((error) => {
    console.error('Market seed failed:', error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePool();
  });