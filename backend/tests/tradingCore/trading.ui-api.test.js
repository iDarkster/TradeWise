import { authHeaders } from './helpers/auth.js';
import request from 'supertest';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { buildApp } from './helpers/app.js';
import { setMarketStatusOverride } from '../../src/modules/trading-core/services/marketData/marketClock.service.js';
import {
  resetMarketDataProvider,
  setMarketDataProvider,
} from '../../src/modules/trading-core/services/marketData/providers/index.js';
import { createStubProvider } from './helpers/market.js';
import { registerUser, uniqueEmail } from './helpers/auth.js';
import { resetDatabase } from './helpers/db.js';
import {
  marketOrder,
  newClientOrderId,
  place,
  seedInstrument,
  setTradingConfig,
} from './helpers/trading.js';

/**
 * The small read endpoints the trading UI depends on: public trading config,
 * the comma-separated order status filter, and one holding by instrument.
 */
const app = buildApp();

beforeEach(async () => {
  await resetDatabase();
  setMarketStatusOverride('closed');
  setMarketDataProvider(createStubProvider());
});

afterEach(() => {
  setMarketStatusOverride(null);
  resetMarketDataProvider();
});

afterAll(async () => {
  // pool is shared for the whole run; never closed by a single file
});

async function newUser(prefix = 'ui-api') {
  const { user, accessToken } = await registerUser(app, { email: uniqueEmail(prefix) });
  return { user, token: accessToken };
}

function get(path, token) {
  const req = request(app).get(path);
  return token ? req.set(authHeaders(token)) : req;
}

describe('GET /api/trading/config', () => {
  it('requires authentication', async () => {
    const response = await get('/api/trading/config');
    expect(response.status).toBe(401);
  });

  it('returns only the public trading rules', async () => {
    await setTradingConfig({
      mode: 'REALISTIC',
      priceBandPercent: '15',
      maxOrderValue: '250000.0000',
      pendingOrderExpiryDays: 5,
      maxPendingOrdersPerUser: 12,
    });
    const { token } = await newUser();

    const response = await get('/api/trading/config', token);
    expect(response.status).toBe(200);
    expect(response.body.data).toEqual({
      mode: 'REALISTIC',
      priceBandPercent: '15',
      maxOrderValue: '250000.0000',
      pendingOrderExpiryDays: 5,
      maxPendingOrdersPerUser: 12,
    });
  });
});

describe('GET /api/orders status filter', () => {
  async function seedOrders() {
    const { user, token } = await newUser('status');
    const instrument = await seedInstrument({ symbol: 'STATCO', price: '1000.0000' });

    const executed = await marketOrder(app, token, {
      instrumentId: instrument.id,
      side: 'BUY',
      quantity: 1,
    });

    const pendingResponse = await place(app, token, {
      instrumentId: instrument.id,
      side: 'BUY',
      orderType: 'LIMIT',
      quantity: 1,
      limitPrice: '900.0000',
      clientOrderId: newClientOrderId('pending'),
    });
    expect(pendingResponse.body.data.order.status).toBe('PENDING');

    // 2000 x 1000 is above the wallet balance but below the order-value cap.
    const rejectedResponse = await place(app, token, {
      instrumentId: instrument.id,
      side: 'BUY',
      orderType: 'MARKET',
      quantity: 2000,
      clientOrderId: newClientOrderId('rejected'),
    });
    const rejected = rejectedResponse.body.data.order;
    expect(rejected.status).toBe('REJECTED');

    return { user, token, executed, rejected, instrument };
  }

  it('keeps the single-status behaviour', async () => {
    const { token } = await seedOrders();

    const response = await get('/api/orders?status=EXECUTED', token);
    expect(response.status).toBe(200);
    expect(response.body.data.map((order) => order.status)).toEqual(['EXECUTED']);
  });

  it('accepts a comma-separated whitelist', async () => {
    const { token } = await seedOrders();

    const response = await get('/api/orders?status=EXECUTED,CANCELLED', token);
    expect(response.status).toBe(200);
    expect(response.body.data.map((order) => order.status)).toEqual(['EXECUTED']);
    expect(response.body.meta.total).toBe(1);

    const allTerminal = await get('/api/orders?status=EXECUTED,CANCELLED,REJECTED', token);
    expect(allTerminal.status).toBe(200);
    expect(allTerminal.body.data.map((order) => order.status).sort()).toEqual([
      'EXECUTED',
      'REJECTED',
    ]);
  });

  it('rejects an unknown status value with 400', async () => {
    const { token } = await seedOrders();

    expect((await get('/api/orders?status=OPEN', token)).status).toBe(400);
    expect((await get('/api/orders?status=EXECUTED,NOPE', token)).status).toBe(400);
    expect((await get('/api/orders?status=EXECUTED,', token)).status).toBe(200);
  });
});

describe('GET /api/portfolio/holdings/by-instrument/:instrumentId', () => {
  it('requires authentication', async () => {
    const response = await get(`/api/portfolio/holdings/by-instrument/${randomUUID()}`);
    expect(response.status).toBe(401);
  });

  it('returns the same holding shape as /portfolio/holdings', async () => {
    const { token } = await newUser('holding');
    const instrument = await seedInstrument({ symbol: 'HELDCO', price: '1000.0000' });
    await marketOrder(app, token, { instrumentId: instrument.id, side: 'BUY', quantity: 3 });

    const single = await get(`/api/portfolio/holdings/by-instrument/${instrument.id}`, token);
    expect(single.status).toBe(200);
    expect(single.body.data.holding).not.toBeNull();
    expect(single.body.data.holding.quantity).toBe(3);
    expect(single.body.data.holding.instrument).toMatchObject({
      id: instrument.id,
      symbol: 'HELDCO',
    });

    const list = await get('/api/portfolio/holdings', token);
    expect(list.status).toBe(200);
    expect(single.body.data.holding).toEqual(list.body.data[0]);
  });

  it('returns holding: null (not a 404) when the user holds no shares', async () => {
    const { token } = await newUser('no-holding');
    const instrument = await seedInstrument({ symbol: 'NONE', price: '500.0000' });

    const response = await get(`/api/portfolio/holdings/by-instrument/${instrument.id}`, token);
    expect(response.status).toBe(200);
    expect(response.body.data).toEqual({ holding: null });
  });

  it('404s for an unknown instrument and 400s for a malformed id', async () => {
    const { token } = await newUser('unknown');

    const unknown = await get(`/api/portfolio/holdings/by-instrument/${randomUUID()}`, token);
    expect(unknown.status).toBe(404);
    expect(unknown.body.error.code).toBe('INSTRUMENT_NOT_FOUND');

    const malformed = await get('/api/portfolio/holdings/by-instrument/not-a-uuid', token);
    expect(malformed.status).toBe(400);
  });
});
