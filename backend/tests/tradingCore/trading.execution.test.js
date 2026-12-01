import { authHeaders } from './helpers/auth.js';
import request from 'supertest';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from './helpers/app.js';
import { runMatchingPass } from '../../src/modules/trading-core/services/trading/matching.service.js';
import { Decimal } from '../../src/modules/trading-core/utils/money.js';
import { setMarketStatusOverride } from '../../src/modules/trading-core/services/marketData/marketClock.service.js';
import { registerUser, uniqueEmail } from './helpers/auth.js';
import { resetDatabase } from './helpers/db.js';
import {
  entriesFor,
  holdingEntriesFor,
  holdingFor,
  marketOrder,
  ordersFor,
  outboxFor,
  place,
  positionsFor,
  seedInstrument,
  setQuote,
  setTradingConfig,
  tradesFor,
  walletFor,
} from './helpers/trading.js';

const app = buildApp();

beforeEach(async () => {
  await resetDatabase();
  setMarketStatusOverride(null);
});

afterEach(() => {
  setMarketStatusOverride(null);
});

afterAll(async () => {
  // pool is shared for the whole run; never closed by a single file
});

async function newUser() {
  const { user, accessToken } = await registerUser(app, { email: uniqueEmail('trading') });
  return { user, token: accessToken };
}

function chargesByCode(trade) {
  return Object.fromEntries(
    trade.charges.charges.map((component) => [component.code, component.amount]),
  );
}

describe('G1 — BUY 100 @ 1000 (MARKET, PRACTICE mode)', () => {
  it('settles exactly, records the trade snapshot and every ledger entry', async () => {
    setMarketStatusOverride('closed');
    const { user, token } = await newUser();
    const instrument = await seedInstrument({ symbol: 'GOLD1', price: '1000.0000' });

    const response = await place(app, token, {
      instrumentId: instrument.id,
      side: 'BUY',
      orderType: 'MARKET',
      quantity: 100,
      clientOrderId: 'golden-g1-buy',
    });

    expect(response.status).toBe(201);
    const { order, trade, replayed } = response.body.data;
    expect(replayed).toBe(false);
    expect(order.status).toBe('EXECUTED');
    expect(order.instrument).toMatchObject({ symbol: 'GOLD1', exchange: 'NSE' });
    expect(order.statusMessage).toBe('Executed.');

    // Trade snapshot
    expect(trade).toMatchObject({
      side: 'BUY',
      quantity: 100,
      price: '1000.0000',
      turnover: '100000.0000',
      totalCharges: '142.2200',
      netAmount: '100142.2200',
      costBasis: null,
      grossPnl: null,
      netPnl: null,
      executedWhileMarketClosed: true,
    });
    expect(trade.chargeSchedule).toMatchObject({ version: 1, name: 'Default equity delivery' });
    expect(trade.charges).toHaveLength(6);
    expect(chargesByCode({ charges: trade })).toMatchObject({
      BROKERAGE: '20.0000',
      STT: '100.0000',
      EXCHANGE_TXN: '2.9700',
      SEBI_FEE: '0.1000',
      STAMP_DUTY: '15.0000',
      GST: '4.1500',
    });

    // Independent recomputation of the snapshot with decimal.js.
    const total = trade.charges.reduce(
      (sum, component) => sum.plus(component.amount),
      new Decimal(0),
    );
    expect(total.toFixed(4)).toBe(trade.totalCharges);
    expect(new Decimal(trade.turnover).plus(total).toFixed(4)).toBe('100142.2200');

    // Wallet: 1,000,000 - 100,142.22
    const wallet = await walletFor(user.id);
    expect(wallet.available_balance).toBe('899857.7800');
    expect(wallet.reserved_balance).toBe('0.0000');
    expect(wallet.total_balance).toBe('899857.7800');

    const entries = await entriesFor(user.id);
    expect(entries.map((entry) => entry.entry_type)).toEqual([
      'INITIAL_CREDIT',
      'ORDER_RESERVE',
      'BUY_SETTLEMENT',
    ]);
    expect(entries[1]).toMatchObject({
      available_delta: '-100142.2200',
      reserved_delta: '100142.2200',
      available_after: '899857.7800',
      reserved_after: '100142.2200',
    });
    expect(entries[2]).toMatchObject({
      available_delta: '0.0000',
      reserved_delta: '-100142.2200',
      available_after: '899857.7800',
      reserved_after: '0.0000',
    });

    // Holding
    const holding = await holdingFor(user.id, instrument.id);
    expect(holding).toMatchObject({
      quantity: 100,
      reserved_quantity: 0,
      invested_amount: '100000.0000',
      buy_charges_basis: '142.2200',
    });
    expect(new Decimal(holding.invested_amount).div(holding.quantity).toFixed(4)).toBe('1000.0000');

    // Holding ledger
    const holdingEntries = await holdingEntriesFor(user.id);
    expect(holdingEntries).toHaveLength(1);
    expect(holdingEntries[0]).toMatchObject({
      entry_type: 'BUY_FILL',
      quantity_delta: 100,
      invested_delta: '100000.0000',
      buy_charges_delta: '142.2200',
      quantity_after: 100,
      invested_after: '100000.0000',
      buy_charges_after: '142.2200',
    });

    // Position
    const positions = await positionsFor(user.id);
    expect(positions).toHaveLength(1);
    expect(positions[0]).toMatchObject({
      status: 'OPEN',
      bought_quantity: 100,
      sold_quantity: 0,
      buy_value: '100000.0000',
      buy_charges: '142.2200',
      realized_pnl: '0.0000',
    });
    expect(positions[0].closed_at).toBeNull();

    // Trade row
    const trades = await tradesFor(user.id);
    expect(trades).toHaveLength(1);
    expect(trades[0].order_id).toBe(order.id);
    expect(trades[0].charge_schedule_id).toBe(trade.chargeSchedule.id);
    expect(trades[0].wallet_entry_id).toBe(entries[2].id);
    expect(trades[0].holding_entry_id).toBe(holdingEntries[0].id);

    // Order
    const orders = await ordersFor(user.id);
    expect(orders).toHaveLength(1);
    expect(orders[0]).toMatchObject({
      status: 'EXECUTED',
      reservation_state: 'CONSUMED',
      reserved_amount: '100142.2200',
    });

    // Outbox
    const events = await outboxFor(user.id);
    expect(events.map((event) => event.event_type)).toEqual(['ORDER_PLACED', 'ORDER_EXECUTED']);
  });
});

describe('G2 — then SELL 100 @ 1100 (MARKET)', () => {
  it('realizes exactly 9704.2600 net and closes the position', async () => {
    setMarketStatusOverride('closed');
    const { user, token } = await newUser();
    const instrument = await seedInstrument({ symbol: 'GOLD2', price: '1000.0000' });

    const buy = await marketOrder(app, token, {
      instrumentId: instrument.id,
      side: 'BUY',
      quantity: 100,
    });
    expect(buy.status).toBe('EXECUTED');

    await setQuote(instrument.id, { price: '1100.0000', previousClose: '1090.0000' });

    const sellResponse = await place(app, token, {
      instrumentId: instrument.id,
      side: 'SELL',
      orderType: 'MARKET',
      quantity: 100,
      clientOrderId: 'golden-g2-sell',
    });

    expect(sellResponse.status).toBe(201);
    const trade = sellResponse.body.data.trade;
    expect(trade).toMatchObject({
      side: 'SELL',
      quantity: 100,
      price: '1100.0000',
      turnover: '110000.0000',
      totalCharges: '153.5200',
      netAmount: '109846.4800',
      costBasis: '100000.0000',
      allocatedBuyCharges: '142.2200',
      grossPnl: '10000.0000',
      netPnl: '9704.2600',
    });

    expect(chargesByCode({ charges: trade })).toMatchObject({
      BROKERAGE: '20.0000',
      STT: '110.0000',
      EXCHANGE_TXN: '3.2700',
      SEBI_FEE: '0.1100',
      DP_CHARGES: '13.5000',
      GST: '6.6400',
    });

    // Independent recomputation: gross - buy charges - sell charges.
    const gross = new Decimal(trade.turnover).minus(trade.costBasis);
    expect(gross.toFixed(4)).toBe(trade.grossPnl);
    const net = gross.minus(trade.allocatedBuyCharges).minus(trade.totalCharges);
    expect(net.toFixed(4)).toBe(trade.netPnl);
    const sellTotal = trade.charges.reduce(
      (sum, component) => sum.plus(component.amount),
      new Decimal(0),
    );
    expect(sellTotal.toFixed(4)).toBe(trade.totalCharges);
    expect(new Decimal(trade.turnover).minus(sellTotal).toFixed(4)).toBe(trade.netAmount);

    const wallet = await walletFor(user.id);
    expect(wallet.available_balance).toBe('1009704.2600');
    expect(wallet.reserved_balance).toBe('0.0000');
    expect(wallet.total_balance).toBe('1009704.2600');

    // Invariant: final wallet - initial wallet == net P&L.
    const delta = new Decimal(wallet.available_balance).minus('1000000.0000');
    expect(delta.toFixed(4)).toBe('9704.2600');
    expect(delta.toFixed(4)).toBe(trade.netPnl);

    const holding = await holdingFor(user.id, instrument.id);
    expect(holding).toMatchObject({
      quantity: 0,
      reserved_quantity: 0,
      invested_amount: '0.0000',
      buy_charges_basis: '0.0000',
      current_position_id: null,
    });

    const positions = await positionsFor(user.id);
    expect(positions).toHaveLength(1);
    expect(positions[0]).toMatchObject({
      status: 'CLOSED',
      bought_quantity: 100,
      sold_quantity: 100,
      sell_value: '110000.0000',
      sell_charges: '153.5200',
      gross_realized_pnl: '10000.0000',
      realized_pnl: '9704.2600',
    });
    expect(positions[0].closed_at).not.toBeNull();

    const holdingEntries = await holdingEntriesFor(user.id);
    expect(holdingEntries.map((entry) => entry.entry_type)).toEqual([
      'BUY_FILL',
      'SELL_RESERVE',
      'SELL_FILL',
    ]);
    expect(holdingEntries[2]).toMatchObject({
      quantity_delta: -100,
      invested_delta: '-100000.0000',
      buy_charges_delta: '-142.2200',
      quantity_after: 0,
      invested_after: '0.0000',
      buy_charges_after: '0.0000',
    });

    const events = await outboxFor(user.id);
    expect(events.map((event) => event.event_type)).toEqual([
      'ORDER_PLACED',
      'ORDER_EXECUTED',
      'ORDER_PLACED',
      'ORDER_EXECUTED',
    ]);
  });
});

describe('G3 — repeated purchases and partial sales', () => {
  it('averages cost and releases the exact remainder on the last sale', async () => {
    const { user, token } = await newUser();
    const instrument = await seedInstrument({ symbol: 'GOLD3', price: '100.0000' });

    await marketOrder(app, token, { instrumentId: instrument.id, side: 'BUY', quantity: 10 });

    await setQuote(instrument.id, { price: '110.0000' });
    await marketOrder(app, token, { instrumentId: instrument.id, side: 'BUY', quantity: 10 });

    let holding = await holdingFor(user.id, instrument.id);
    expect(holding.quantity).toBe(20);
    expect(holding.invested_amount).toBe('2100.0000');
    expect(new Decimal(holding.invested_amount).div(holding.quantity).toFixed(4)).toBe('105.0000');

    const firstSell = await marketOrder(app, token, {
      instrumentId: instrument.id,
      side: 'SELL',
      quantity: 7,
    });
    expect(firstSell.status).toBe('EXECUTED');

    const firstTrade = (await tradesFor(user.id)).find((trade) => trade.side === 'SELL');
    expect(firstTrade.cost_basis).toBe('735.0000');

    holding = await holdingFor(user.id, instrument.id);
    expect(holding.quantity).toBe(13);
    expect(holding.invested_amount).toBe('1365.0000');

    await marketOrder(app, token, { instrumentId: instrument.id, side: 'SELL', quantity: 13 });

    const sellTrades = (await tradesFor(user.id)).filter((trade) => trade.side === 'SELL');
    expect(sellTrades[1].cost_basis).toBe('1365.0000');

    holding = await holdingFor(user.id, instrument.id);
    expect(holding.invested_amount).toBe('0.0000');
    expect(holding.quantity).toBe(0);

    const positions = await positionsFor(user.id);
    expect(positions).toHaveLength(1);
    expect(positions[0].status).toBe('CLOSED');
    expect(positions[0].realized_pnl).toBe(
      new Decimal(sellTrades[0].net_pnl).plus(sellTrades[1].net_pnl).toFixed(4),
    );
  });
});

describe('G4 — LIMIT orders', () => {
  it('fills a LIMIT BUY at the quote with a refund when the price improved', async () => {
    const { user, token } = await newUser();
    const instrument = await seedInstrument({ symbol: 'GOLD4', price: '990.0000' });

    const response = await place(app, token, {
      instrumentId: instrument.id,
      side: 'BUY',
      orderType: 'LIMIT',
      quantity: 10,
      limitPrice: '1000.0000',
      clientOrderId: 'golden-g4-limit-buy',
    });

    const { order, trade } = response.body.data;
    expect(order.status).toBe('EXECUTED');
    expect(trade.price).toBe('990.0000');
    // Reserve was computed at the limit price, execution at 990.
    // Reserve at the LIMIT price (10,000 turnover + 23.67 charges), then the
    // fill at 990 refunds the difference.
    expect(order.reservedAmount).toBe('10023.6700');

    const wallet = await walletFor(user.id);
    expect(wallet.reserved_balance).toBe('0.0000');
    expect(wallet.available_balance).toBe(
      new Decimal('1000000.0000').minus(trade.netAmount).toFixed(4),
    );
    expect(trade.netAmount).toBe('9923.5300');
  });

  it('queues a LIMIT BUY below the market, fills it on a drop and refunds the excess', async () => {
    const { user, token } = await newUser();
    const instrument = await seedInstrument({ symbol: 'GOLD4B', price: '990.0000' });

    const response = await place(app, token, {
      instrumentId: instrument.id,
      side: 'BUY',
      orderType: 'LIMIT',
      quantity: 10,
      limitPrice: '950.0000',
      clientOrderId: 'golden-g4-queued',
    });

    const order = response.body.data.order;
    expect(order.status).toBe('PENDING');
    expect(order.reservationState).toBe('HELD');
    expect(order.reservedAmount).toBe('9522.9800');
    expect(response.body.data.trade).toBeNull();

    let wallet = await walletFor(user.id);
    expect(wallet.reserved_balance).toBe('9522.9800');
    expect(wallet.available_balance).toBe('990477.0200');

    // Price drops below the limit: the matching run fills at the quote.
    await setQuote(instrument.id, { price: '949.0000' });
    const pass = await runMatchingPass();
    expect(pass).toMatchObject({ skipped: false, ordersSeen: 1, executed: 1 });

    const [executed] = await ordersFor(user.id);
    expect(executed.status).toBe('EXECUTED');

    const [trade] = await tradesFor(user.id);
    expect(trade.price).toBe('949.0000');

    wallet = await walletFor(user.id);
    expect(wallet.reserved_balance).toBe('0.0000');
    expect(wallet.available_balance).toBe(
      new Decimal('1000000.0000').minus(trade.net_amount).toFixed(4),
    );
  });

  it('returns the whole reserve when a pending LIMIT BUY is cancelled', async () => {
    const { user, token } = await newUser();
    const instrument = await seedInstrument({ symbol: 'GOLD4C', price: '1000.0000' });

    const placed = await place(app, token, {
      instrumentId: instrument.id,
      side: 'BUY',
      orderType: 'LIMIT',
      quantity: 5,
      limitPrice: '900.0000',
      clientOrderId: 'golden-g4-cancel',
    });
    const order = placed.body.data.order;
    expect(order.status).toBe('PENDING');

    const response = await request(app)
      .post(`/api/orders/${order.id}/cancel`)
      .set(authHeaders(token));

    expect(response.status).toBe(200);
    expect(response.body.data.order.status).toBe('CANCELLED');
    expect(response.body.data.order.statusReason).toBe('USER_CANCELLED');

    const wallet = await walletFor(user.id);
    expect(wallet.available_balance).toBe('1000000.0000');
    expect(wallet.reserved_balance).toBe('0.0000');
  });
});

describe('G5 — trading modes', () => {
  it('PRACTICE mode executes a MARKET order while the market is closed', async () => {
    setMarketStatusOverride('closed');
    const { user, token } = await newUser();
    const instrument = await seedInstrument({ symbol: 'GOLD5A', price: '500.0000' });

    const order = await marketOrder(app, token, {
      instrumentId: instrument.id,
      side: 'BUY',
      quantity: 1,
    });

    expect(order.status).toBe('EXECUTED');
    expect(order.executedWhileMarketClosed).toBe(true);
    const [trade] = await tradesFor(user.id);
    expect(trade.executed_while_market_closed).toBe(true);
    expect(trade.price).toBe('500.0000');
  });

  it('REALISTIC mode rejects a MARKET order while closed and executes after open', async () => {
    setMarketStatusOverride('closed');
    await setTradingConfig({ mode: 'REALISTIC' });

    const { user, token } = await newUser();
    const instrument = await seedInstrument({ symbol: 'GOLD5B', price: '500.0000' });

    const rejected = await place(app, token, {
      instrumentId: instrument.id,
      side: 'BUY',
      orderType: 'MARKET',
      quantity: 1,
      clientOrderId: 'golden-g5-rejected',
    });

    expect(rejected.status).toBe(201);
    expect(rejected.body.data.order.status).toBe('REJECTED');
    expect(rejected.body.data.order.statusReason).toBe('MARKET_CLOSED');
    expect(rejected.body.data.order.statusMessage).toMatch(/market is closed/i);

    let wallet = await walletFor(user.id);
    expect(wallet.available_balance).toBe('1000000.0000');
    expect(wallet.reserved_balance).toBe('0.0000');
    expect(await tradesFor(user.id)).toHaveLength(0);

    // A LIMIT order is still accepted while closed, as PENDING.
    const queued = await place(app, token, {
      instrumentId: instrument.id,
      side: 'BUY',
      orderType: 'LIMIT',
      quantity: 1,
      limitPrice: '510.0000',
      clientOrderId: 'golden-g5-queued',
    });
    expect(queued.body.data.order.status).toBe('PENDING');

    // Market opens: the matching run executes it.
    setMarketStatusOverride('open');
    const pass = await runMatchingPass();
    expect(pass.executed).toBe(1);

    wallet = await walletFor(user.id);
    expect(wallet.reserved_balance).toBe('0.0000');
    const [trade] = await tradesFor(user.id);
    expect(trade.executed_while_market_closed).toBe(false);
  });
});
