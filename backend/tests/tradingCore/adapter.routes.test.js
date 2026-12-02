import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { tradingCoreRouter } from '../../src/modules/trading-core/routes/index.js';
import { buildApp } from './helpers/app.js';
import { authHeaders, createAdmin, registerUser } from './helpers/auth.js';
import { pool, resetDatabase } from './helpers/db.js';

/**
 * The authorization matrix.
 *
 * Every route the module mounts on the host must sit behind the host's session
 * guard, and every `/api/admin/*` route behind the host's ADMIN role check. The
 * route list is a snapshot so an accidentally-mounted router (for example an
 * out-of-scope admin users/audit-log surface) fails the build instead of
 * silently shipping.
 *
 * Path parameters are filled with a constant UUID: authorization runs before any
 * handler, so the value never matters here.
 */
const app = buildApp();
const API = '/api';
const PARAM = '00000000-0000-4000-8000-000000000000';

const EXPECTED_ROUTES = [
  'DELETE /admin/charges/schedules/:id',
  'DELETE /watchlists/:id',
  'DELETE /watchlists/:id/items/:instrumentId',
  'GET /admin/charges/schedules',
  'GET /admin/charges/schedules/:id',
  'GET /admin/market/instruments',
  'GET /admin/market/status',
  'GET /admin/settings/initial-balance',
  'GET /admin/trading/config',
  'GET /admin/trading/orders',
  'GET /admin/trading/orders/:id',
  'GET /admin/trading/stats',
  'GET /admin/trading/trades',
  'GET /admin/users/:id/wallet',
  'GET /admin/users/:id/wallet/transactions',
  'GET /admin/wallets/reconcile',
  'GET /charges/schedule',
  'GET /market/indices',
  'GET /market/indices/:symbol',
  'GET /market/instruments/:id',
  'GET /market/instruments/:id/chart',
  'GET /market/instruments/:id/history',
  'GET /market/instruments/:id/quote',
  'GET /market/instruments/by-symbol/:exchange/:symbol',
  'GET /market/movers',
  'GET /market/quotes',
  'GET /market/search',
  'GET /market/sectors',
  'GET /market/status',
  'GET /market/stocks',
  'GET /orders/',
  'GET /orders/:id',
  'GET /portfolio/allocation',
  'GET /portfolio/analysis',
  'GET /portfolio/holdings',
  'GET /portfolio/holdings/by-instrument/:instrumentId',
  'GET /portfolio/summary',
  'GET /positions/',
  'GET /positions/:id',
  'GET /positions/summary',
  'GET /trades/',
  'GET /trades/:id',
  'GET /trades/export',
  'GET /trading-core/modules',
  'GET /trading/config',
  'GET /wallet/',
  'GET /wallet/transactions',
  'GET /watchlists/',
  'GET /watchlists/:id/items',
  'GET /watchlists/membership',
  'PATCH /admin/market/instruments/:id',
  'PATCH /watchlists/:id',
  'POST /admin/charges/preview',
  'POST /admin/charges/schedules',
  'POST /admin/charges/schedules/:id/activate',
  'POST /admin/market/instruments',
  'POST /admin/market/refresh',
  'POST /admin/trading/match',
  'POST /admin/trading/reconcile',
  'POST /admin/users/:id/wallet/adjust',
  'POST /charges/estimate',
  'POST /orders/',
  'POST /orders/:id/cancel',
  'POST /orders/preview',
  'POST /watchlists/',
  'POST /watchlists/:id/items',
  'PUT /admin/charges/schedules/:id',
  'PUT /admin/settings/initial-balance',
  'PUT /admin/trading/config'
];

function collectRoutes(router, base = '') {
  const routes = [];
  for (const layer of router.stack) {
    if (layer.route) {
      const path = base + layer.route.path;
      for (const method of Object.keys(layer.route.methods)) {
        routes.push(`${method.toUpperCase()} ${path}`);
      }
    } else if (layer.name === 'router' && layer.handle?.stack) {
      // `router.use(subRouter)` reports rawPath '/', which must not become '//'.
      const mount = layer.rawPath === '/' || layer.rawPath === undefined ? '' : layer.rawPath;
      routes.push(...collectRoutes(layer.handle, `${base}${mount}`));
    }
  }
  return routes;
}

const ROUTES = collectRoutes(tradingCoreRouter).sort();

function urlFor(route) {
  const path = route.split(' ')[1].replace(/:([A-Za-z]+)/g, PARAM);
  return `${API}${path}`;
}

function methodFor(route) {
  return route.split(' ')[0].toLowerCase();
}

/** Bodies are intentionally empty: the role guard runs before validation. */
function send(route, headers) {
  const request_ = request(app)[methodFor(route)](urlFor(route)).set(headers);
  return methodFor(route) === 'get' ? request_ : request_.send({});
}

let admin;

beforeAll(async () => {
  await resetDatabase();
  admin = await createAdmin(app);
}, 60_000);

afterAll(async () => {
  await pool.query('DELETE FROM public."User" WHERE email = $1', [admin.email]);
});

describe('mounted route surface', () => {
  it('mounts exactly the in-scope routes', () => {
    expect(ROUTES).toEqual(EXPECTED_ROUTES);
  });

  it('has no duplicate route entries', () => {
    expect(new Set(ROUTES).size).toBe(ROUTES.length);
  });

  it('rejects every route without a host session', async () => {
    const failures = [];
    for (const route of ROUTES) {
      const response = await send(route, {});
      if (response.status !== 401 || response.body?.error?.code !== 'UNAUTHENTICATED') {
        failures.push(`${route} -> ${response.status} ${response.body?.error?.code}`);
      }
    }
    expect(failures).toEqual([]);
  }, 120_000);

  it('rejects a forged bearer token on every route', async () => {
    const failures = [];
    for (const route of ROUTES) {
      const response = await send(route, { Authorization: 'Bearer not-a-real-session' });
      if (response.status !== 401) failures.push(`${route} -> ${response.status}`);
    }
    expect(failures).toEqual([]);
  }, 120_000);

  it('rejects a signed-in non-admin on every admin route', async () => {
    const { accessToken } = await registerUser(app);
    const failures = [];
    for (const route of ROUTES.filter((entry) => entry.includes(' /admin/'))) {
      const response = await send(route, authHeaders(accessToken));
      if (response.status !== 403 || response.body?.error?.code !== 'FORBIDDEN') {
        failures.push(`${route} -> ${response.status} ${response.body?.error?.code}`);
      }
    }
    expect(failures).toEqual([]);
  }, 120_000);

  it('lets an admin through the role guard on every admin route', async () => {
    const failures = [];
    for (const route of ROUTES.filter((entry) => entry.includes(' /admin/'))) {
      const response = await send(route, authHeaders(admin.accessToken));
      if (response.status === 401 || response.status === 403 || response.status >= 500) {
        failures.push(`${route} -> ${response.status} ${response.body?.error?.code}`);
      }
    }
    expect(failures).toEqual([]);
  }, 120_000);

  it('returns enabled modules and scheduler status for authenticated callers', async () => {
    const { accessToken } = await registerUser(app);
    const response = await request(app)
      .get(`${API}/trading-core/modules`)
      .set(authHeaders(accessToken));

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.data.modules).toEqual([
      'market',
      'wallet',
      'charges',
      'portfolio',
      'trading',
      'watchlist',
    ]);
    expect(response.body.data.schedulerEnabled).toBe(false);
  });

  it('leaves unknown paths to the host 404 handler', async () => {
    const response = await request(app).get(`${API}/does-not-exist`);
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });
});
