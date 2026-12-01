import { authHeaders } from './helpers/auth.js';
import request from 'supertest';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from './helpers/app.js';
import { Decimal } from '../../src/modules/trading-core/utils/money.js';
import { setMarketStatusOverride } from '../../src/modules/trading-core/services/marketData/marketClock.service.js';
import {
  resetMarketDataProvider,
  setMarketDataProvider,
} from '../../src/modules/trading-core/services/marketData/providers/index.js';
import { registerUser, uniqueEmail } from './helpers/auth.js';
import { createStubProvider } from './helpers/market.js';
import { pool, resetDatabase } from './helpers/db.js';
import { marketOrder, seedInstrument, setQuote, tradesFor } from './helpers/trading.js';

const app = buildApp();

beforeEach(async () => {
  await resetDatabase();
  setMarketStatusOverride('closed');
  resetMarketDataProvider();
});

afterEach(() => {
  setMarketStatusOverride(null);
  resetMarketDataProvider();
});

afterAll(async () => {
  // pool is shared for the whole run; never closed by a single file
});

async function newUser(prefix = 'portfolio') {
  const { user, accessToken } = await registerUser(app, { email: uniqueEmail(prefix) });
  return { user, token: accessToken };
}

const get = (path, token) => request(app).get(path).set(authHeaders(token));

describe('GET /api/portfolio/holdings', () => {
  it('values holdings with derived averages and day change', async () => {
    const { token } = await newUser();
    const alpha = await seedInstrument({
      symbol: 'ALPHA',
      price: '100.0000',
      previousClose: '90.0000',
      sector: 'Technology',
    });
    const beta = await seedInstrument({
      symbol: 'BETA',
      price: '50.0000',
      previousClose: '55.0000',
      sector: 'Energy',
    });

    await marketOrder(app, token, { instrumentId: alpha.id, side: 'BUY', quantity: 10 });
    await marketOrder(app, token, { instrumentId: beta.id, side: 'BUY', quantity: 20 });

    // Move the prices after purchase.
    await setQuote(alpha.id, { price: '110.0000', previousClose: '100.0000' });
    await setQuote(beta.id, { price: '45.0000', previousClose: '50.0000' });

    const response = await get('/api/portfolio/holdings', token);
    expect(response.status).toBe(200);
    expect(response.body.data).toHaveLength(2);

    const a = response.body.data.find((item) => item.instrument.symbol === 'ALPHA');
    expect(a).toMatchObject({
      quantity: 10,
      reservedQuantity: 0,
      availableQuantity: 10,
      avgPrice: '100.0000',
      investedAmount: '1000.0000',
      currentPrice: '110.0000',
      currentValue: '1100.0000',
      unrealizedPnl: '100.0000',
      unrealizedPnlPercent: '10.0000',
      dayChange: '100.0000',
      dayChangePercent: '10.0000',
      isStale: false,
    });
    expect(a.instrument).toMatchObject({ symbol: 'ALPHA', exchange: 'NSE' });

    const b = response.body.data.find((item) => item.instrument.symbol === 'BETA');
    expect(b.unrealizedPnl).toBe('-100.0000');

    // Default sort is currentValue desc; every money field is a string.
    expect(response.body.data.map((item) => item.instrument.symbol)).toEqual(['ALPHA', 'BETA']);
    for (const item of response.body.data) {
      expect(typeof item.currentValue).toBe('string');
      expect(typeof item.investedAmount).toBe('string');
    }
    expect(response.body.meta).toMatchObject({ incompleteValuation: false, count: 2 });
  });

  it('flags a holding without a quote instead of inventing a price', async () => {
    const { token } = await newUser();
    const instrument = await seedInstrument({ symbol: 'NOQUOTEP', price: '100.0000' });
    await marketOrder(app, token, { instrumentId: instrument.id, side: 'BUY', quantity: 1 });

    await pool.query('DELETE FROM market_quotes WHERE instrument_id = $1', [instrument.id]);

    // Without a cached quote and with the provider failing there is no price at
    // all — the holding must be flagged, not valued.
    const provider = createStubProvider();
    provider.getQuotes = async () => {
      throw new Error('provider down');
    };
    setMarketDataProvider(provider);

    const response = await get('/api/portfolio/holdings', token);
    expect(response.status).toBe(200);
    expect(response.body.data[0]).toMatchObject({ currentPrice: null, currentValue: null });
    expect(response.body.meta.incompleteValuation).toBe(true);
  });

  it('respects a whitelisted sort', async () => {
    const { token } = await newUser();
    const alpha = await seedInstrument({ symbol: 'SORTA', price: '100.0000' });
    const beta = await seedInstrument({ symbol: 'SORTB', price: '10.0000' });
    await marketOrder(app, token, { instrumentId: alpha.id, side: 'BUY', quantity: 1 });
    await marketOrder(app, token, { instrumentId: beta.id, side: 'BUY', quantity: 50 });

    const response = await get('/api/portfolio/holdings?sort=symbol&order=asc', token);
    expect(response.body.data.map((item) => item.instrument.symbol)).toEqual(['SORTA', 'SORTB']);

    const bad = await get('/api/portfolio/holdings?sort=dropTable', token);
    expect(bad.status).toBe(400);
  });
});

describe('GET /api/portfolio/summary', () => {
  it('aggregates value, P&L, charges, wallet and net worth', async () => {
    const { user, token } = await newUser();
    const instrument = await seedInstrument({ symbol: 'SUMM', price: '100.0000' });

    await marketOrder(app, token, { instrumentId: instrument.id, side: 'BUY', quantity: 10 });
    await setQuote(instrument.id, { price: '120.0000', previousClose: '118.0000' });
    await marketOrder(app, token, { instrumentId: instrument.id, side: 'SELL', quantity: 4 });

    const response = await get('/api/portfolio/summary', token);
    expect(response.status).toBe(200);

    const data = response.body.data;
    const trades = await tradesFor(user.id);

    // Holding: 6 shares left, invested 600, valued 720.
    expect(data).toMatchObject({
      investedAmount: '600.0000',
      currentValue: '720.0000',
      unrealizedPnl: '120.0000',
      holdingsCount: 1,
      tradingMode: 'PRACTICE',
      isStale: false,
      incompleteValuation: false,
    });

    const realized = trades
      .filter((trade) => trade.side === 'SELL')
      .reduce((sum, trade) => sum.plus(trade.net_pnl), new Decimal(0));
    expect(data.realizedPnl).toBe(realized.toFixed(4));

    const charges = trades.reduce((sum, trade) => sum.plus(trade.total_charges), new Decimal(0));
    expect(data.totalChargesPaid).toBe(charges.toFixed(4));

    expect(data.wallet.totalBalance).toBe(
      new Decimal(data.wallet.availableBalance).plus(data.wallet.reservedBalance).toFixed(4),
    );
    expect(data.netWorth).toBe(
      new Decimal(data.wallet.totalBalance).plus(data.currentValue).toFixed(4),
    );
    expect(data.dayChange).toBe(new Decimal('2.0000').times(6).toFixed(4));
  });
});

describe('GET /api/portfolio/allocation', () => {
  it('produces weights that add up to exactly 100.00', async () => {
    const { user, token } = await newUser();
    const a = await seedInstrument({ symbol: 'ALLOC1', price: '100.0000', sector: 'Technology' });
    const b = await seedInstrument({ symbol: 'ALLOC2', price: '30.0000', sector: 'Energy' });
    const c = await seedInstrument({ symbol: 'ALLOC3', price: '7.0000', sector: 'Technology' });

    await marketOrder(app, token, { instrumentId: a.id, side: 'BUY', quantity: 3 });
    await marketOrder(app, token, { instrumentId: b.id, side: 'BUY', quantity: 7 });
    await marketOrder(app, token, { instrumentId: c.id, side: 'BUY', quantity: 11 });

    const response = await get('/api/portfolio/allocation', token);
    expect(response.status).toBe(200);

    const { byHolding, bySector, cash, totalValue } = response.body.data;

    const holdingSum = byHolding.reduce(
      (sum, item) => sum.plus(item.weightPercent),
      new Decimal(0),
    );
    const sectorSum = bySector.reduce((sum, item) => sum.plus(item.weightPercent), new Decimal(0));
    const grandTotal = holdingSum.plus(cash.weightPercent);

    expect(grandTotal.toFixed(2)).toBe('100.00');
    expect(sectorSum.plus(cash.weightPercent).toFixed(2)).toBe('100.00');
    expect(byHolding.every((item) => /^\d+\.\d{2}$/.test(item.weightPercent))).toBe(true);

    // Sector weights are aggregated, not per holding.
    const tech = bySector.find((item) => item.sector === 'Technology');
    const techValue = byHolding
      .filter((item) => item.symbol.startsWith('ALLOC1') || item.symbol.startsWith('ALLOC3'))
      .reduce((sum, item) => sum.plus(item.value), new Decimal(0));
    expect(tech.value).toBe(techValue.toFixed(4));

    expect(
      new Decimal(cash.value)
        .plus(byHolding.reduce((sum, item) => sum.plus(item.value), new Decimal(0)))
        .toFixed(4),
    ).toBe(totalValue);

    void user;
  });
});

describe('positions and trades', () => {
  it('lists open and closed positions with live valuation and detail trades', async () => {
    const { user, token } = await newUser();
    const instrument = await seedInstrument({ symbol: 'POSIT', price: '100.0000' });

    await marketOrder(app, token, { instrumentId: instrument.id, side: 'BUY', quantity: 10 });
    await setQuote(instrument.id, { price: '110.0000' });
    await marketOrder(app, token, { instrumentId: instrument.id, side: 'SELL', quantity: 10 });
    await marketOrder(app, token, { instrumentId: instrument.id, side: 'BUY', quantity: 5 });

    const open = await get('/api/positions', token);
    expect(open.status).toBe(200);
    expect(open.body.data).toHaveLength(1);
    expect(open.body.data[0]).toMatchObject({
      status: 'OPEN',
      boughtQuantity: 5,
      soldQuantity: 0,
      remainingQuantity: 5,
      avgPrice: '110.0000',
      realizedPnl: '0.0000',
    });
    expect(open.body.meta.total).toBe(1);

    const closed = await get('/api/positions?status=closed', token);
    expect(closed.body.data).toHaveLength(1);
    expect(closed.body.data[0]).toMatchObject({
      status: 'CLOSED',
      boughtQuantity: 10,
      soldQuantity: 10,
      remainingQuantity: 0,
    });
    expect(closed.body.data[0].closedAt).not.toBeNull();

    const all = await get('/api/positions?status=all', token);
    expect(all.body.data).toHaveLength(2);

    const detail = await get(`/api/positions/${closed.body.data[0].id}`, token);
    expect(detail.status).toBe(200);
    expect(detail.body.data.position.id).toBe(closed.body.data[0].id);
    // A position's detail carries every trade in the round trip.
    expect(detail.body.data.trades).toHaveLength(2);
    expect(detail.body.data.trades.map((trade) => trade.side)).toEqual(['BUY', 'SELL']);
    expect(detail.body.data.trades[1]).toMatchObject({ side: 'SELL', quantity: 10 });

    const otherUser = await newUser('positions');
    const hidden = await request(app)
      .get(`/api/positions/${closed.body.data[0].id}`)
      .set(authHeaders(otherUser.token));
    expect(hidden.status).toBe(404);

    const trades = await get('/api/trades?side=SELL', token);
    expect(trades.status).toBe(200);
    expect(trades.body.data).toHaveLength(1);
    expect(trades.body.data[0]).toMatchObject({
      side: 'SELL',
      quantity: 10,
      grossPnl: '100.0000',
    });
    expect(trades.body.data[0].netPnl).toBe(
      new Decimal('100.0000')
        .minus(trades.body.data[0].allocatedBuyCharges)
        .minus(trades.body.data[0].totalCharges)
        .toFixed(4),
    );
    expect(Array.isArray(trades.body.data[0].charges)).toBe(true);

    const tradeDetail = await get(`/api/trades/${trades.body.data[0].id}`, token);
    expect(tradeDetail.status).toBe(200);
    expect(tradeDetail.body.data.id).toBe(trades.body.data[0].id);

    void user;
  });

  it('paginates trades with meta totals', async () => {
    const { token } = await newUser();
    const instrument = await seedInstrument({ symbol: 'PAGE', price: '100.0000' });

    for (let index = 0; index < 3; index += 1) {
      await marketOrder(app, token, { instrumentId: instrument.id, side: 'BUY', quantity: 1 });
    }

    const page = await get('/api/trades?page=2&pageSize=2', token);
    expect(page.body.data).toHaveLength(1);
    expect(page.body.meta).toEqual({ page: 2, pageSize: 2, total: 3 });

    const filtered = await get(`/api/trades?instrumentId=${instrument.id}&side=BUY`, token);
    expect(filtered.body.meta.total).toBe(3);

    const empty = await get('/api/trades?from=2030-01-01', token);
    expect(empty.body.data).toHaveLength(0);
  });

  it('lists orders with stable paging and filters', async () => {
    const { token } = await newUser();
    const instrument = await seedInstrument({ symbol: 'ORDLIST', price: '100.0000' });

    await marketOrder(app, token, { instrumentId: instrument.id, side: 'BUY', quantity: 1 });
    await marketOrder(app, token, { instrumentId: instrument.id, side: 'SELL', quantity: 1 });

    const response = await get('/api/orders?pageSize=1', token);
    expect(response.body.data).toHaveLength(1);
    expect(response.body.meta).toEqual({ page: 1, pageSize: 1, total: 2 });
    // Newest first by default.
    expect(response.body.data[0].side).toBe('SELL');

    const ascending = await get('/api/orders?order=asc', token);
    expect(ascending.body.data[0].side).toBe('BUY');

    const executed = await get('/api/orders?status=executed', token);
    expect(executed.body.data).toHaveLength(2);

    const detail = await get(`/api/orders/${ascending.body.data[0].id}`, token);
    expect(detail.status).toBe(200);
    expect(detail.body.data.trade).not.toBeNull();
  });
});
