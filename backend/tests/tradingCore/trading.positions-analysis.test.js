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
import * as walletService from '../../src/modules/trading-core/services/wallet.service.js';
import { reconcileTrading } from '../../src/modules/trading-core/services/trading/tradingReconciliation.service.js';
import { exportTrades } from '../../src/modules/trading-core/services/trading/tradeExport.service.js';
import { createAdmin, registerUser, uniqueEmail } from './helpers/auth.js';
import { createInstrument, createStubProvider, insertQuote } from './helpers/market.js';
import { pool, resetDatabase } from './helpers/db.js';
import {
  cancel,
  marketOrder,
  newClientOrderId,
  place,
  preview,
  seedInstrument,
  setQuote,
} from './helpers/trading.js';

/**
 * Positions lifecycle additions, the positions summary, portfolio analysis
 * (including the net-worth identity), the CSV export and 4dp preview prices.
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

async function newUser(prefix = 'pos-analysis') {
  const { user, accessToken } = await registerUser(app, { email: uniqueEmail(prefix) });
  return { user, token: accessToken };
}

const get = (path, token) => request(app).get(path).set(authHeaders(token));

describe('order preview price formatting (A0)', () => {
  it('returns every price and money field at 4 decimal places', async () => {
    const { token } = await newUser('preview-dp');
    const instrument = await seedInstrument({
      symbol: 'DPPRICE',
      price: '146.7000',
      previousClose: '140.0000',
    });

    const response = await preview(app, token, {
      instrumentId: instrument.id,
      side: 'BUY',
      orderType: 'LIMIT',
      quantity: 2,
      limitPrice: '146.7',
    });

    expect(response.status).toBe(200);
    const data = response.body.data;
    expect(data.referencePrice).toBe('146.7000');
    expect(data.reservePrice).toBe('146.7000');
    expect(data.turnover).toBe('293.4000');
    expect(data.requiredFunds).toMatch(/^\d+\.\d{4}$/);
    expect(data.availableFunds).toMatch(/^\d+\.\d{4}$/);
    expect(data.charges.totalCharges).toMatch(/^\d+\.\d{4}$/);
  });
});

describe('positions lifecycle additions (A1)', () => {
  it('adds holdingDays, closed-only returnPercent and open valuation', async () => {
    const { token } = await newUser('lifecycle');
    const openInstrument = await seedInstrument({ symbol: 'LIFEOPEN', price: '123.4567' });
    const closedInstrument = await seedInstrument({ symbol: 'LIFECLOS', price: '100.1234' });

    await marketOrder(app, token, {
      instrumentId: openInstrument.id,
      side: 'BUY',
      quantity: 3,
    });
    await setQuote(openInstrument.id, { price: '130.1111' });
    await marketOrder(app, token, {
      instrumentId: openInstrument.id,
      side: 'SELL',
      quantity: 1,
    });

    await marketOrder(app, token, {
      instrumentId: closedInstrument.id,
      side: 'BUY',
      quantity: 4,
    });
    await setQuote(closedInstrument.id, { price: '111.2345' });
    await marketOrder(app, token, {
      instrumentId: closedInstrument.id,
      side: 'SELL',
      quantity: 4,
    });

    // Give the closed round trip a three-day holding period.
    const closedList = await get('/api/positions?status=closed', token);
    expect(closedList.status).toBe(200);
    expect(closedList.body.data).toHaveLength(1);
    const closed = closedList.body.data[0];
    await pool.query(`UPDATE positions SET opened_at = now() - INTERVAL '3 days' WHERE id = $1`, [
      closed.id,
    ]);

    const detail = await get(`/api/positions/${closed.id}`, token);
    expect(detail.status).toBe(200);
    const closedPosition = detail.body.data.position;

    // The detail view carries the same instrument fields as the list, so the
    // detail sheet can show the name and logo without a second lookup.
    expect(closedPosition.instrument).toEqual(closed.instrument);
    expect(closedPosition.instrument.symbol).toBe(closedInstrument.symbol);
    expect(detail.body.data.trades[0].instrument).toEqual(closed.instrument);

    expect(typeof closedPosition.holdingDays).toBe('number');
    expect(closedPosition.holdingDays).toBeGreaterThanOrEqual(3);
    expect(closedPosition.holdingDays).toBeLessThan(3.1);

    const expectedReturn = new Decimal(closedPosition.realizedPnl)
      .div(new Decimal(closedPosition.buyValue).plus(closedPosition.buyCharges))
      .times(100)
      .toFixed(2);
    expect(closedPosition.returnPercent).toBe(expectedReturn);
    expect(closedPosition.returnPercent).toMatch(/^-?\d+\.\d{2}$/);

    const openList = await get('/api/positions?status=open', token);
    expect(openList.body.data).toHaveLength(1);
    const open = openList.body.data[0];
    expect(open.returnPercent).toBeNull();
    expect(typeof open.holdingDays).toBe('number');
    expect(open.remainingQuantity).toBe(2);
    expect(open.unrealizedPnl).not.toBeNull();

    // Detail repeats the same values.
    const openDetail = await get(`/api/positions/${open.id}`, token);
    expect(openDetail.body.data.position.holdingDays).toBe(open.holdingDays);
    expect(openDetail.body.data.position.returnPercent).toBeNull();
  });

  it('filters by the lifecycle date column and supports the sort whitelist', async () => {
    const { token } = await newUser('lifecycle-filter');
    const instrument = await seedInstrument({ symbol: 'LIFEFILT', price: '50.0000' });

    await marketOrder(app, token, { instrumentId: instrument.id, side: 'BUY', quantity: 2 });
    await marketOrder(app, token, { instrumentId: instrument.id, side: 'SELL', quantity: 2 });
    await marketOrder(app, token, { instrumentId: instrument.id, side: 'BUY', quantity: 1 });

    const future = await get('/api/positions?status=closed&from=2030-01-01', token);
    expect(future.body.data).toHaveLength(0);

    // A window around the database's current date (its day boundary can differ
    // from the UTC date on a non-UTC machine).
    const from = new Date(Date.now() - 2 * 86_400_000).toISOString().slice(0, 10);
    const to = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
    const closedToday = await get(`/api/positions?status=closed&from=${from}&to=${to}`, token);
    expect(closedToday.body.data).toHaveLength(1);

    const byInstrument = await get(
      `/api/positions?status=all&instrumentId=${instrument.id}`,
      token,
    );
    expect(byInstrument.body.meta.total).toBe(2);

    const sorted = await get('/api/positions?status=all&sort=realizedPnl&order=desc', token);
    expect(sorted.status).toBe(200);
    const sortedPnls = sorted.body.data.map((item) => new Decimal(item.realizedPnl));
    expect(
      sortedPnls.every((value, index) => index === 0 || sortedPnls[index - 1].gte(value)),
    ).toBe(true);

    for (const sort of ['openedAt', 'closedAt', 'holdingDays']) {
      expect((await get(`/api/positions?status=all&sort=${sort}`, token)).status).toBe(200);
    }

    const invalid = await get('/api/positions?sort=dropTable', token);
    expect(invalid.status).toBe(400);
  });
});

describe('GET /api/positions/summary (A2)', () => {
  it('counts winners/losers, rounds the win rate and names best/worst', async () => {
    const { token } = await newUser('pos-summary');
    const winner = await seedInstrument({ symbol: 'SUMWIN', price: '100.1234' });
    const loser = await seedInstrument({ symbol: 'SUMLOSE', price: '90.4321' });
    const open = await seedInstrument({ symbol: 'SUMOPEN', price: '75.5555' });

    await marketOrder(app, token, { instrumentId: winner.id, side: 'BUY', quantity: 10 });
    await setQuote(winner.id, { price: '120.6789' });
    await marketOrder(app, token, { instrumentId: winner.id, side: 'SELL', quantity: 10 });

    await marketOrder(app, token, { instrumentId: loser.id, side: 'BUY', quantity: 10 });
    await setQuote(loser.id, { price: '80.1234' });
    await marketOrder(app, token, { instrumentId: loser.id, side: 'SELL', quantity: 10 });

    await marketOrder(app, token, { instrumentId: open.id, side: 'BUY', quantity: 5 });

    const response = await get('/api/positions/summary', token);
    expect(response.status).toBe(200);

    const data = response.body.data;
    expect(data).toMatchObject({
      openCount: 1,
      closedCount: 2,
      closedWinners: 1,
      closedLosers: 1,
      closedBreakeven: 0,
      winRatePercent: '50.00',
    });
    expect(data.totalRealizedPnl).toMatch(/^-?\d+\.\d{4}$/);
    expect(typeof data.avgHoldingDays).toBe('number');
    expect(data.best.instrument.symbol).toBe('SUMWIN');
    expect(data.worst.instrument.symbol).toBe('SUMLOSE');
    expect(data.best.returnPercent).toMatch(/^-?\d+\.\d{2}$/);
    expect(data.worst.realizedPnl.startsWith('-')).toBe(true);

    // A fresh account has zeros and nulls, never fabricated winners.
    const empty = await newUser('pos-summary-empty');
    const emptyResponse = await get('/api/positions/summary', empty.token);
    expect(emptyResponse.body.data).toMatchObject({
      openCount: 0,
      closedCount: 0,
      closedWinners: 0,
      closedLosers: 0,
      closedBreakeven: 0,
      winRatePercent: null,
      totalRealizedPnl: '0.0000',
      avgHoldingDays: null,
      best: null,
      worst: null,
    });
  });
});

describe('GET /api/portfolio/analysis (A3)', () => {
  it('returns the allocation-independent analysis blocks with correct math', async () => {
    const { token } = await newUser('analysis');
    const best = await seedInstrument({ symbol: 'ANABEST', price: '100.0000' });
    const weak = await seedInstrument({ symbol: 'ANAWEAK', price: '200.0000' });

    await marketOrder(app, token, { instrumentId: best.id, side: 'BUY', quantity: 10 });
    await marketOrder(app, token, { instrumentId: weak.id, side: 'BUY', quantity: 2 });
    await setQuote(best.id, { price: '150.1234' });
    await setQuote(weak.id, { price: '170.0000' });
    await marketOrder(app, token, { instrumentId: best.id, side: 'SELL', quantity: 4 });

    const response = await get('/api/portfolio/analysis', token);
    expect(response.status).toBe(200);
    const data = response.body.data;

    expect(data.startingCapital).toBe('1000000.0000');
    expect(data.incompleteValuation).toBe(false);
    expect(data.isStale).toBe(false);

    // Existing valuation rules: remaining 6 best + 2 weak.
    expect(data.investedAmount).toBe('1000.0000');
    expect(data.currentValue).toBe('1240.7404');
    expect(data.unrealizedPnl).toBe('240.7404');

    // Charges by component sum exactly to the stored total.
    const componentSum = data.charges.byComponent.reduce(
      (sum, item) => sum.plus(item.amount),
      new Decimal(0),
    );
    expect(componentSum.toFixed(4)).toBe(data.charges.totalCharges);
    expect(data.charges.tradesCount).toBe(3);
    expect(data.charges.chargesPercentOfTradedValue).toMatch(/^\d+\.\d{2}$/);
    expect(data.charges.byComponent.length).toBeGreaterThan(0);
    expect(data.charges.byComponent[0].label).toEqual(expect.any(String));

    expect(data.contributors.top.map((item) => item.instrument.symbol)).toEqual([
      'ANABEST',
      'ANAWEAK',
    ]);
    expect(data.contributors.bottom[0].instrument.symbol).toBe('ANAWEAK');
    expect(data.contributors.top[0].unrealizedPnlPercent).toMatch(/^-?\d+\.\d{2}$/);

    const expectedTotal = new Decimal(data.realizedPnl)
      .plus(data.unrealizedPnl)
      .minus(data.buyChargesOnHeldShares);
    expect(expectedTotal.toFixed(4)).toBe(data.totalPnlAfterCharges);
    expect(new Decimal(data.netWorth).minus(data.startingCapital).toFixed(4)).toBe(
      data.totalPnlAfterCharges,
    );
  });

  it('handles an empty account and an incomplete valuation', async () => {
    const empty = await newUser('analysis-empty');
    const response = await get('/api/portfolio/analysis', empty.token);
    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({
      startingCapital: '1000000.0000',
      investedAmount: '0.0000',
      currentValue: '0.0000',
      unrealizedPnl: '0.0000',
      realizedPnl: '0.0000',
      buyChargesOnHeldShares: '0.0000',
      totalPnlAfterCharges: '0.0000',
      netWorth: '1000000.0000',
      incompleteValuation: false,
    });
    expect(response.body.data.contributors).toEqual({ top: [], bottom: [] });
    expect(response.body.data.charges).toMatchObject({
      totalCharges: '0.0000',
      byComponent: [],
      tradedValue: '0.0000',
      chargesPercentOfTradedValue: null,
      tradesCount: 0,
    });

    const user = await newUser('analysis-missing');
    const instrument = await seedInstrument({ symbol: 'ANANOQ', price: '100.0000' });
    await marketOrder(app, user.token, {
      instrumentId: instrument.id,
      side: 'BUY',
      quantity: 2,
    });
    await pool.query('DELETE FROM market_quotes WHERE instrument_id = $1', [instrument.id]);
    const provider = createStubProvider();
    provider.getQuotes = async () => {
      throw new Error('provider down');
    };
    setMarketDataProvider(provider);

    const missing = await get('/api/portfolio/analysis', user.token);
    expect(missing.status).toBe(200);
    expect(missing.body.data.incompleteValuation).toBe(true);
    expect(missing.body.data.currentValue).toBe('0.0000');
    expect(missing.body.data.contributors).toEqual({ top: [], bottom: [] });
  });

  it('holds netWorth - startingCapital == totalPnlAfterCharges on a mixed scenario', async () => {
    const admin = await createAdmin(app);
    const first = await newUser('invariant-one');
    const second = await newUser('invariant-two');

    const alpha = await seedInstrument({ symbol: 'INVA', price: '146.7123' });
    const beta = await seedInstrument({ symbol: 'INVB', price: '77.7777' });
    const gamma = await seedInstrument({ symbol: 'INVC', price: '33.3333' });

    // User one: buy twice, partial sell, buy another, a pending limit order,
    // a rejected order and one admin credit + debit.
    await marketOrder(app, first.token, { instrumentId: alpha.id, side: 'BUY', quantity: 3 });
    await marketOrder(app, first.token, { instrumentId: alpha.id, side: 'BUY', quantity: 2 });
    await setQuote(alpha.id, { price: '151.3379' });
    await marketOrder(app, first.token, { instrumentId: alpha.id, side: 'SELL', quantity: 1 });
    await marketOrder(app, first.token, { instrumentId: beta.id, side: 'BUY', quantity: 2 });

    const pending = await place(app, first.token, {
      instrumentId: beta.id,
      side: 'BUY',
      orderType: 'LIMIT',
      quantity: 1,
      limitPrice: '70.0000',
      clientOrderId: newClientOrderId('inv-pending'),
    });
    expect(pending.body.data.order.status).toBe('PENDING');

    const rejected = await place(app, first.token, {
      instrumentId: beta.id,
      side: 'BUY',
      orderType: 'MARKET',
      quantity: 500000,
      clientOrderId: newClientOrderId('inv-rejected'),
    });
    expect(rejected.body.data.order.status).toBe('REJECTED');

    await walletService.adjustWallet({
      adminId: admin.id,
      userId: first.user.id,
      direction: 'credit',
      amount: '500.2500',
      reason: 'Invariant test credit',
    });
    await walletService.adjustWallet({
      adminId: admin.id,
      userId: first.user.id,
      direction: 'debit',
      amount: '100.1000',
      reason: 'Invariant test debit',
    });

    // User two: a partial sell on a cheap, awkward decimal price.
    await marketOrder(app, second.token, { instrumentId: gamma.id, side: 'BUY', quantity: 7 });
    await setQuote(gamma.id, { price: '40.0047' });
    await marketOrder(app, second.token, { instrumentId: gamma.id, side: 'SELL', quantity: 2 });

    for (const { token } of [first, second]) {
      const response = await get('/api/portfolio/analysis', token);
      expect(response.status).toBe(200);
      const data = response.body.data;

      expect(data.incompleteValuation).toBe(false);
      expect(new Decimal(data.netWorth).minus(data.startingCapital).toFixed(4)).toBe(
        data.totalPnlAfterCharges,
      );

      const components = data.charges.byComponent.reduce(
        (sum, item) => sum.plus(item.amount),
        new Decimal(0),
      );
      expect(components.toFixed(4)).toBe(data.charges.totalCharges);
    }

    const firstAnalysis = await get('/api/portfolio/analysis', first.token);
    // INR 10,00,000 starting capital + 500.25 credit - 100.10 debit.
    expect(firstAnalysis.body.data.startingCapital).toBe('1000400.1500');

    const reconciliation = await reconcileTrading();
    expect(reconciliation.ok).toBe(true);
    expect(reconciliation.checked.netWorthUsers).toBeGreaterThanOrEqual(2);
  });
});

describe('GET /api/trades/export (A4)', () => {
  it('requires authentication and downloads an RFC-4180 CSV with stable headers', async () => {
    expect((await request(app).get('/api/trades/export')).status).toBe(401);

    const { token } = await newUser('csv');
    const instrument = await seedInstrument({ symbol: 'CSVCO', price: '100.1234' });

    await marketOrder(app, token, { instrumentId: instrument.id, side: 'BUY', quantity: 2 });
    await setQuote(instrument.id, { price: '110.5678' });
    await marketOrder(app, token, { instrumentId: instrument.id, side: 'SELL', quantity: 1 });

    const response = await get('/api/trades/export', token);
    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toContain('text/csv');
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.headers['content-disposition']).toMatch(
      /^attachment; filename="tradewise-trades-\d{4}-\d{2}-\d{2}\.csv"$/,
    );
    expect(response.headers['x-export-truncated']).toBeUndefined();

    const lines = response.text.trim().split('\r\n');
    expect(lines[0]).toBe(
      'trade_id,order_id,executed_at,symbol,exchange,side,quantity,price,turnover,total_charges,net_amount,cost_basis,allocated_buy_charges,gross_pnl,net_pnl,charge_schedule_version,executed_while_market_closed',
    );
    expect(lines).toHaveLength(3); // header + two trades, ascending by execution.
    expect(lines[1]).toContain(',CSVCO,NSE,BUY,2,100.1234,');
    expect(lines[2]).toContain(',CSVCO,NSE,SELL,1,110.5678,');
    expect(lines[1]).toMatch(/T\d{2}:\d{2}:\d{2}\.\d{3}Z,/);

    const sells = await get('/api/trades/export?side=SELL', token);
    expect(sells.text.trim().split('\r\n')).toHaveLength(2);
    expect(sells.text).toContain(',SELL,');

    const future = await get('/api/trades/export?from=2030-01-01', token);
    expect(future.text.trim().split('\r\n')).toHaveLength(1);

    expect((await get('/api/trades/export?from=2030-01-01&to=2020-01-01', token)).status).toBe(400);
  });

  it('neutralises spreadsheet formulas and escapes quotes/commas', async () => {
    const { token } = await newUser('csv-injection');
    const malicious = await createInstrument({
      symbol: '=HYPERLINK("x","y")',
      name: 'Malicious, "quoted" name',
    });
    await insertQuote(malicious.id, { price: '10.0000', previousClose: '9.0000' });
    await marketOrder(app, token, {
      instrumentId: malicious.id,
      side: 'BUY',
      quantity: 1,
    });

    const response = await get('/api/trades/export', token);
    expect(response.status).toBe(200);
    // Starts with a formula character -> single quote prefix; inner quotes doubled.
    expect(response.text).toContain(`'=HYPERLINK(""x"",""y"")`);

    // If a comma or newline ever reaches an exported text cell it is quoted.
    const { buildTradesCsv } = await import('../../src/modules/trading-core/services/trading/tradeExport.service.js');
    const csv = buildTradesCsv([
      {
        id: 't1',
        order_id: 'o1',
        executed_at: new Date('2026-01-01T00:00:00Z'),
        symbol: 'A,B',
        exchange: 'N"SE',
        side: 'BUY',
        quantity: 1,
        price: '1.0000',
        turnover: '1.0000',
        total_charges: '0.0000',
        net_amount: '1.0000',
        cost_basis: null,
        allocated_buy_charges: null,
        gross_pnl: null,
        net_pnl: '-1.0000',
        charges: { schedule: { version: 2 } },
        executed_while_market_closed: true,
      },
    ]);
    expect(csv).toContain('"A,B"');
    expect(csv).toContain('"N""SE"');
    expect(csv).toContain(',-1.0000,'); // numeric negatives are never prefixed
    expect(csv).toContain(',true');
  });

  it('caps the export and reports truncation', async () => {
    const { user, token } = await newUser('csv-cap');
    const instrument = await seedInstrument({ symbol: 'CSVCAP', price: '100.0000' });
    await marketOrder(app, token, { instrumentId: instrument.id, side: 'BUY', quantity: 1 });
    await marketOrder(app, token, { instrumentId: instrument.id, side: 'BUY', quantity: 1 });

    const capped = await exportTrades({ userId: user.id, query: {}, maxRows: 1 });
    expect(capped.truncated).toBe(true);
    expect(capped.rowCount).toBe(1);
    expect(capped.csv.trim().split('\r\n')).toHaveLength(2);

    const full = await exportTrades({ userId: user.id, query: {} });
    expect(full.truncated).toBe(false);
    expect(full.rowCount).toBe(2);
  });

  it("never exports another user's trades", async () => {
    const one = await newUser('csv-one');
    const two = await newUser('csv-two');
    const instrument = await seedInstrument({ symbol: 'CSVISOL', price: '100.0000' });
    await marketOrder(app, one.token, { instrumentId: instrument.id, side: 'BUY', quantity: 1 });

    const other = await get('/api/trades/export', two.token);
    expect(other.status).toBe(200);
    expect(other.text.trim().split('\r\n')).toHaveLength(1);
  });

  it('rate limits downloads to 10 per minute with the JSON error envelope', async () => {
    const { token } = await newUser('csv-limit');
    for (let index = 0; index < 10; index += 1) {
      expect((await get('/api/trades/export', token)).status).toBe(200);
    }
    const limited = await get('/api/trades/export', token);
    expect(limited.status).toBe(429);
    expect(limited.body.success).toBe(false);
    expect(limited.body.error.code).toBe('RATE_LIMITED');
  });
});

describe('positions summary route isolation', () => {
  it('never mixes users and 404s an unknown position', async () => {
    const one = await newUser('iso-one');
    const two = await newUser('iso-two');
    const instrument = await seedInstrument({ symbol: 'ISOCO', price: '10.0000' });
    await marketOrder(app, one.token, { instrumentId: instrument.id, side: 'BUY', quantity: 1 });

    const twoSummary = await get('/api/positions/summary', two.token);
    expect(twoSummary.body.data.openCount).toBe(0);

    const list = await get('/api/positions', one.token);
    const id = list.body.data[0].id;
    expect((await get(`/api/positions/${id}`, two.token)).status).toBe(404);
    expect((await get('/api/positions/not-a-uuid', one.token)).status).toBe(400);

    // A cancelled order leaves no trade behind, but must not corrupt analysis.
    const pending = await place(app, one.token, {
      instrumentId: instrument.id,
      side: 'BUY',
      orderType: 'LIMIT',
      quantity: 1,
      limitPrice: '8.0000',
      clientOrderId: newClientOrderId('iso-cancel'),
    });
    expect(pending.body.data.order.status).toBe('PENDING');
    expect((await cancel(app, one.token, pending.body.data.order.id)).status).toBe(200);

    const analysis = await get('/api/portfolio/analysis', one.token);
    expect(analysis.status).toBe(200);
    expect(
      new Decimal(analysis.body.data.netWorth).minus(analysis.body.data.startingCapital).toFixed(4),
    ).toBe(analysis.body.data.totalPnlAfterCharges);
  });
});
