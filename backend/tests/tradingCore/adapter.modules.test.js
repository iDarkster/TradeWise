import request from 'supertest';
import express from 'express';
import { beforeAll, describe, expect, it } from 'vitest';
import { createTradingCoreRouter } from '../../src/modules/trading-core/index.js';
import { requireAuth, requireCsrf, requireRole } from '../../src/middleware/auth.js';
import { getConfig } from '../../src/config/env.js';

describe('module flags', () => {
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

  it('mounts market routes', async () => {
    const res = await request(app).get('/api/market/status');
    expect(res.status).not.toBe(404);
  });

  it('returns 404 for disabled modules', async () => {
    for (const path of ['/api/wallet', '/api/orders', '/api/charges', '/api/watchlists', '/api/portfolio', '/api/positions', '/api/trades', '/api/trading/config']) {
      const res = await request(app).get(path);
      expect(res.status, path).toBe(404);
    }
  });
});