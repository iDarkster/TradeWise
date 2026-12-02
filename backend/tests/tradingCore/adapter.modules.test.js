import request from 'supertest';
import express from 'express';
import { beforeAll, describe, expect, it } from 'vitest';
import { createTradingCoreRouter } from '../../src/modules/trading-core/index.js';
import {
  ALL_MODULES,
  loadEnabledModules,
  parseEnabledModules,
  TradingModuleConfigurationError,
} from '../../src/modules/trading-core/config/modules.js';
import { requireAuth, requireCsrf, requireRole } from '../../src/middleware/auth.js';
import { getConfig } from '../../src/config/env.js';

describe('module flags', () => {
  describe('configuration parsing & defaults', () => {
    it('defaults TRADING_CORE_MODULES to all six modules', () => {
      expect(loadEnabledModules({})).toEqual([...ALL_MODULES]);
      expect(loadEnabledModules({ NODE_ENV: 'development' })).toEqual([...ALL_MODULES]);
      expect(loadEnabledModules({ NODE_ENV: 'production' })).toEqual([...ALL_MODULES]);
      expect(loadEnabledModules({ TRADING_CORE_MODULES: '' })).toEqual([...ALL_MODULES]);
      expect(parseEnabledModules([])).toEqual([...ALL_MODULES]);
      expect(ALL_MODULES).toEqual([
        'market',
        'wallet',
        'charges',
        'portfolio',
        'trading',
        'watchlist',
      ]);
    });

    it('enforces module dependency rules and rejects unknown names', () => {
      expect(() => parseEnabledModules('trading')).toThrow(TradingModuleConfigurationError);
      expect(() => parseEnabledModules('portfolio')).toThrow(TradingModuleConfigurationError);
      expect(() => parseEnabledModules('watchlist')).toThrow(TradingModuleConfigurationError);
      expect(() => parseEnabledModules('market,bogus')).toThrow(TradingModuleConfigurationError);
    });
  });

  describe('restricted module mounting', () => {
    let app;
    beforeAll(() => {
      app = express();
      app.use(express.json());
      app.use(
        '/api',
        createTradingCoreRouter({
          requireAuth,
          requireRole,
          requireCsrf,
          databaseUrl: getConfig().databaseUrl,
          enabledModules: ['market'],
        }),
      );
    });

    it('mounts market routes and /api/trading-core/modules', async () => {
      const statusRes = await request(app).get('/api/market/status');
      expect(statusRes.status).not.toBe(404);

      const modulesRes = await request(app).get('/api/trading-core/modules');
      expect(modulesRes.status).toBe(401);
    });

    it('returns 404 for disabled modules', async () => {
      for (const path of [
        '/api/wallet',
        '/api/orders',
        '/api/charges/schedule',
        '/api/watchlists',
        '/api/portfolio/summary',
        '/api/positions',
        '/api/trades',
        '/api/trading/config',
      ]) {
        const res = await request(app).get(path);
        expect(res.status, path).toBe(404);
      }
    });
  });

  describe('default all-six-modules mounting', () => {
    let app;
    beforeAll(() => {
      app = express();
      app.use(express.json());
      app.use(
        '/api',
        createTradingCoreRouter({
          requireAuth,
          requireRole,
          requireCsrf,
          databaseUrl: getConfig().databaseUrl,
        }),
      );
    });

    it('mounts every module when enabledModules is omitted', async () => {
      for (const path of [
        '/api/trading-core/modules',
        '/api/market/status',
        '/api/wallet',
        '/api/orders',
        '/api/charges/schedule',
        '/api/watchlists',
        '/api/portfolio/summary',
        '/api/positions',
        '/api/trades',
        '/api/trading/config',
      ]) {
        const res = await request(app).get(path);
        expect(res.status, path).toBe(401);
      }
    });
  });
});
