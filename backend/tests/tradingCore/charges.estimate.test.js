import { authHeaders } from './helpers/auth.js';
import request from 'supertest';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from './helpers/app.js';
import { chargeEstimateLimiter } from '../../src/modules/trading-core/middleware/rateLimit.js';
import { invalidateScheduleCache } from '../../src/modules/trading-core/services/chargeSchedule.service.js';
import {
  resetMarketDataProvider,
  setMarketDataProvider,
} from '../../src/modules/trading-core/services/marketData/providers/index.js';
import { resetQuoteState } from '../../src/modules/trading-core/services/marketData/quote.service.js';
import { registerUser } from './helpers/auth.js';
import { resetDatabase, truncateChargeTables } from './helpers/db.js';
import { createInstrument, createStubProvider, insertQuote } from './helpers/market.js';

const app = buildApp();
const auth = authHeaders;

let stub;

beforeEach(async () => {
  await resetDatabase();
  stub = createStubProvider();
  setMarketDataProvider(stub);
  resetQuoteState();
});

afterEach(() => {
  resetMarketDataProvider();
  resetQuoteState();
});

afterAll(async () => {
  // pool is shared for the whole run; never closed by a single file
});

async function setup() {
  const learner = await registerUser(app);
  const instrument = await createInstrument({ symbol: 'CHGCO', name: 'Charge Company' });
  return { learner, instrument };
}

describe('GET /api/charges/schedule', () => {
  it('requires authentication', async () => {
    const response = await request(app).get('/api/charges/schedule');
    expect(response.status).toBe(401);
    // The host's session middleware answers first: it owns the 401 envelope.
    expect(response.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('returns the active schedule with decimal-string rates', async () => {
    const { learner } = await setup();
    const response = await request(app).get('/api/charges/schedule').set(auth(learner.accessToken));

    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({
      segment: 'EQUITY_DELIVERY',
      version: 1,
      name: 'Default equity delivery',
      status: 'active',
    });
    expect(response.body.data.rules).toHaveLength(7);
    expect(response.body.data.rules.map((rule) => rule.code)).toEqual([
      'BROKERAGE',
      'STT',
      'EXCHANGE_TXN',
      'SEBI_FEE',
      'STAMP_DUTY',
      'DP_CHARGES',
      'GST',
    ]);

    const brokerage = response.body.data.rules[0];
    expect(brokerage).toMatchObject({
      label: 'Brokerage',
      side: 'BOTH',
      calcType: 'PERCENT',
      rate: '0.10000000',
      minAmount: '5.0000',
      maxAmount: '20.0000',
      rounding: 'PAISE',
      isGstBase: true,
      displayOrder: 1,
    });
    for (const rule of response.body.data.rules) {
      expect(typeof rule.rate === 'string' || rule.rate === null).toBe(true);
    }
  });

  it('returns 503 instead of zero charges when nothing is active', async () => {
    const { learner, instrument } = await setup();
    await truncateChargeTables();
    invalidateScheduleCache();

    const schedule = await request(app).get('/api/charges/schedule').set(auth(learner.accessToken));
    expect(schedule.status).toBe(503);
    expect(schedule.body.error.code).toBe('CHARGE_SCHEDULE_UNAVAILABLE');

    const estimate = await request(app)
      .post('/api/charges/estimate')
      .set(auth(learner.accessToken))
      .send({ instrumentId: instrument.id, side: 'BUY', quantity: 10, price: '100.0000' });
    expect(estimate.status).toBe(503);
    expect(estimate.body.error.code).toBe('CHARGE_SCHEDULE_UNAVAILABLE');
  });
});

describe('POST /api/charges/estimate', () => {
  it('requires authentication', async () => {
    const response = await request(app).post('/api/charges/estimate').send({});
    expect(response.status).toBe(401);
  });

  it('matches the BUY golden value for an explicit price', async () => {
    const { learner, instrument } = await setup();

    const response = await request(app)
      .post('/api/charges/estimate')
      .set(auth(learner.accessToken))
      .send({ instrumentId: instrument.id, side: 'BUY', quantity: 100, price: '1000.0000' });

    expect(response.status).toBe(200);
    const data = response.body.data;
    expect(data).toMatchObject({
      instrument: {
        id: instrument.id,
        symbol: 'CHGCO',
        exchange: 'NSE',
        name: 'Charge Company',
      },
      side: 'BUY',
      quantity: 100,
      price: '1000.0000',
      priceSource: 'provided',
      turnover: '100000.0000',
      gstBase: '23.0700',
      totalCharges: '142.2200',
      netPayable: '100142.2200',
      schedule: { id: expect.any(String), version: 1, name: 'Default equity delivery' },
      warnings: [],
      disclaimer:
        'Charges are simulated for educational purposes and may differ from real brokers.',
    });
    expect(data.netProceeds).toBeUndefined();
    expect(data.priceAsOf).toBeUndefined();

    const byCode = Object.fromEntries(data.charges.map((charge) => [charge.code, charge.amount]));
    expect(byCode).toEqual({
      BROKERAGE: '20.0000',
      STT: '100.0000',
      EXCHANGE_TXN: '2.9700',
      SEBI_FEE: '0.1000',
      STAMP_DUTY: '15.0000',
      GST: '4.1500',
    });

    // No monetary field is a JSON number.
    expect(typeof data.turnover).toBe('string');
    expect(typeof data.totalCharges).toBe('string');
    expect(typeof data.netPayable).toBe('string');
    for (const charge of data.charges) expect(typeof charge.amount).toBe('string');
  });

  it('matches the SELL golden value for an explicit price', async () => {
    const { learner, instrument } = await setup();

    const response = await request(app)
      .post('/api/charges/estimate')
      .set(auth(learner.accessToken))
      .send({ instrumentId: instrument.id, side: 'SELL', quantity: 100, price: '1000.0000' });

    expect(response.status).toBe(200);
    const data = response.body.data;
    expect(data).toMatchObject({
      turnover: '100000.0000',
      gstBase: '36.5700',
      totalCharges: '143.1500',
      netProceeds: '99856.8500',
    });
    expect(data.netPayable).toBeUndefined();
    expect(data.charges.find((charge) => charge.code === 'DP_CHARGES').amount).toBe('13.5000');
    expect(data.charges.some((charge) => charge.code === 'STAMP_DUTY')).toBe(false);
  });

  it('accepts an integer quantity string and the minimum-order golden value', async () => {
    const { learner, instrument } = await setup();

    const response = await request(app)
      .post('/api/charges/estimate')
      .set(auth(learner.accessToken))
      .send({ instrumentId: instrument.id, side: 'BUY', quantity: '1', price: '500.0000' });

    expect(response.status).toBe(200);
    expect(response.body.data.totalCharges).toBe('6.9900');
    expect(response.body.data.netPayable).toBe('506.9900');
  });

  it('rejects invalid quantity and price input', async () => {
    const { learner, instrument } = await setup();
    const bad = [
      { quantity: 1.5, price: '100.0000' },
      { quantity: 0, price: '100.0000' },
      { quantity: -2, price: '100.0000' },
      { quantity: 1_000_001, price: '100.0000' },
      { quantity: '1.5', price: '100.0000' },
      { quantity: 10, price: 1000 },
      { quantity: 10, price: '0' },
      { quantity: 10, price: '100.00001' },
      { quantity: 10, price: '-5.0000' },
      { quantity: 10, side: 'SHORT', price: '100.0000' },
    ];

    for (const body of bad) {
      const response = await request(app)
        .post('/api/charges/estimate')
        .set(auth(learner.accessToken))
        .send({ instrumentId: instrument.id, side: 'BUY', ...body });
      expect(response.status, JSON.stringify(body)).toBe(400);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
    }

    const missingSide = await request(app)
      .post('/api/charges/estimate')
      .set(auth(learner.accessToken))
      .send({ instrumentId: instrument.id, quantity: 10, price: '100.0000' });
    expect(missingSide.status).toBe(400);
  });

  it('rejects unknown, inactive and non-tradable instruments', async () => {
    const { learner } = await setup();

    const unknown = await request(app)
      .post('/api/charges/estimate')
      .set(auth(learner.accessToken))
      .send({
        instrumentId: '00000000-0000-4000-8000-000000000000',
        side: 'BUY',
        quantity: 10,
        price: '100.0000',
      });
    expect(unknown.status).toBe(404);
    expect(unknown.body.error.code).toBe('INSTRUMENT_NOT_FOUND');

    const inactive = await createInstrument({ symbol: 'GONE', isActive: false });
    const inactiveResponse = await request(app)
      .post('/api/charges/estimate')
      .set(auth(learner.accessToken))
      .send({ instrumentId: inactive.id, side: 'BUY', quantity: 10, price: '100.0000' });
    expect(inactiveResponse.status).toBe(404);

    const index = await createInstrument({
      symbol: 'CHGIDX',
      providerSymbol: '^CHGIDX',
      instrumentType: 'index',
    });
    const indexResponse = await request(app)
      .post('/api/charges/estimate')
      .set(auth(learner.accessToken))
      .send({ instrumentId: index.id, side: 'BUY', quantity: 10, price: '100.0000' });
    expect(indexResponse.status).toBe(409);
    expect(indexResponse.body.error.code).toBe('INSTRUMENT_NOT_TRADABLE');
  });

  it('uses the market price when none is supplied', async () => {
    const { learner, instrument } = await setup();
    stub.quotePrice = 250;

    const response = await request(app)
      .post('/api/charges/estimate')
      .set(auth(learner.accessToken))
      .send({ instrumentId: instrument.id, side: 'BUY', quantity: 10 });

    expect(response.status).toBe(200);
    const data = response.body.data;
    expect(data.priceSource).toBe('market');
    expect(data.price).toBe('250.0000');
    expect(data.turnover).toBe('2500.0000');
    expect(data.isStale).toBe(false);
    expect(typeof data.priceAsOf).toBe('string');
    expect(Number.isNaN(Date.parse(data.priceAsOf))).toBe(false);
    expect(stub.calls.quotes).toBeGreaterThan(0);
  });

  it('flags a stale market price when the provider is unavailable', async () => {
    const { learner, instrument } = await setup();
    await insertQuote(instrument.id, {
      price: '100.0000',
      fetchedAt: new Date(Date.now() - 20 * 60 * 1000),
      providerTime: new Date(Date.now() - 20 * 60 * 1000),
    });
    stub.failQuotes = new Error('provider down');

    const response = await request(app)
      .post('/api/charges/estimate')
      .set(auth(learner.accessToken))
      .send({ instrumentId: instrument.id, side: 'SELL', quantity: 10 });

    expect(response.status).toBe(200);
    expect(response.body.data.priceSource).toBe('market');
    expect(response.body.data.isStale).toBe(true);
  });

  it('returns 503 when no quote can be obtained', async () => {
    const { learner, instrument } = await setup();
    stub.failQuotes = new Error('provider down');

    const response = await request(app)
      .post('/api/charges/estimate')
      .set(auth(learner.accessToken))
      .send({ instrumentId: instrument.id, side: 'BUY', quantity: 10 });

    expect(response.status).toBe(503);
    expect(response.body.error.code).toBe('MARKET_DATA_UNAVAILABLE');
  });

  it('rate-limits estimates per user with the standard error envelope', async () => {
    const { learner, instrument } = await setup();
    const body = { instrumentId: instrument.id, side: 'BUY', quantity: 1, price: '100.0000' };

    let last;
    for (let index = 0; index < 120; index += 1) {
      last = await request(app)
        .post('/api/charges/estimate')
        .set(auth(learner.accessToken))
        .send(body);
      if (last.status !== 200) break;
    }
    expect(last.status).toBe(200);

    const limited = await request(app)
      .post('/api/charges/estimate')
      .set(auth(learner.accessToken))
      .send(body);

    expect(limited.status).toBe(429);
    expect(limited.body).toEqual({
      success: false,
      error: { code: 'RATE_LIMITED', message: expect.any(String) },
    });

    chargeEstimateLimiter.resetKey(learner.user.id);
  }, 20000);
});
