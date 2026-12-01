import { randomUUID } from 'node:crypto';

import { pool, withTransaction } from '../../db/pool.js';
import {
  buyChargesForSale,
  costBasisForSale,
  isExecutableNow,
  limitAllowsFill,
} from '../../domain/trading/orderRules.js';
import * as holdingLedger from '../../repositories/holdingTransaction.repository.js';
import * as holdings from '../../repositories/holding.repository.js';
import * as instruments from '../../repositories/instrument.repository.js';
import * as orders from '../../repositories/order.repository.js';
import * as outbox from '../../repositories/outbox.repository.js';
import * as positions from '../../repositories/position.repository.js';
import * as trades from '../../repositories/trade.repository.js';
import { AppError } from '../../utils/AppError.js';
import { add, sub, toDecimal, toMoneyString } from '../../utils/money.js';
import { computeCharges } from '../chargeSchedule.service.js';
import { getMarketStatus } from '../marketData/marketClock.service.js';
import { getTradablePrice } from '../marketData/quote.service.js';
import * as walletService from '../wallet.service.js';
import { evaluateOrder, loadMarketContext } from './orderValidation.service.js';
import { toOrderView, toTradeView } from './orderViews.js';
import { getTradingConfig } from './tradingConfig.service.js';

/**
 * ORDER SERVICE — placement, execution, cancellation and expiry.
 *
 * LOCK ORDER (project-wide, mandatory): orders -> wallets -> holdings.
 *   previewOrder   no locks (read-only)
 *   placeOrder     the new order row, then the wallet (BUY) or the holding (SELL)
 *   executeOrder   order FOR UPDATE, then wallet, then holding
 *   cancelOrder    order FOR UPDATE, then wallet (BUY) or holding (SELL)
 *   expireOrder    order FOR UPDATE, then wallet (BUY) or holding (SELL)
 * Instruments and quotes are never locked.
 *
 * Every write happens inside ONE transaction supplied by the caller
 * (`executeOrder`) or opened here (`placeOrder`, `cancelOrder`, `expireOrder`),
 * so cash, shares, the ledgers, the trade, the order and the outbox event can
 * never disagree.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

function moneyString(value) {
  return toMoneyString(value);
}

/** Every price/money field in a preview is a fixed 4dp decimal string. */
function previewMoney(value) {
  return value === null || value === undefined ? null : toMoneyString(value);
}

function sameMoney(a, b) {
  if (a === null && b === null) return true;
  if (a === null || b === null) return false;
  return toDecimal(a).eq(toDecimal(b));
}

function sameRequest(order, input) {
  return (
    order.instrument_id === input.instrumentId &&
    order.side === input.side &&
    order.order_type === input.orderType &&
    order.quantity === Number(input.quantity) &&
    sameMoney(order.limit_price, input.limitPrice ?? null)
  );
}

function replayConflict(existing) {
  return AppError.conflict(
    'This clientOrderId was already used for a different order.',
    { existingOrderId: existing.id },
    'IDEMPOTENCY_KEY_REUSED',
  );
}

async function instrumentMap(rows) {
  const ids = [...new Set(rows.map((row) => row.instrument_id))];
  if (ids.length === 0) return new Map();
  const list = await instruments.findByIds(ids);
  return new Map(list.map((row) => [row.id, row]));
}

/** Shapes the evaluator result for POST /api/orders/preview. */
export async function previewOrder({ userId, input, now = new Date() }) {
  const evaluated = await evaluateOrder(pool, { userId, input, now });

  const base = {
    tradingMode: evaluated.tradingMode,
    marketState: evaluated.marketState,
    marketOpen: evaluated.marketOpen ?? null,
    quantity: evaluated.quantity,
    side: evaluated.side,
    orderType: evaluated.orderType,
    referencePrice: previewMoney(evaluated.referencePrice),
    priceAsOf: evaluated.priceAsOf ?? null,
    isStale: evaluated.isStale ?? null,
    turnover: previewMoney(evaluated.turnover),
    charges: evaluated.charges ?? null,
    requiredFunds: previewMoney(evaluated.requiredFunds),
    availableFunds: previewMoney(evaluated.availableFunds),
    requiredQuantity: evaluated.requiredQuantity ?? 0,
    availableQuantity: evaluated.availableQuantity ?? 0,
    reservePrice: previewMoney(evaluated.reservePrice),
    executableNow: evaluated.executableNow ?? false,
    warnings: evaluated.warnings ?? [],
  };

  if (!evaluated.ok) {
    return {
      ...base,
      canPlace: false,
      expectedOutcome: 'REJECTED',
      rejectionCode: evaluated.reason,
      rejectionMessage: evaluated.message,
    };
  }

  return {
    ...base,
    canPlace: true,
    expectedOutcome: evaluated.expectedOutcome,
  };
}

async function insertOrder(client, order) {
  return orders.insert(order, client);
}

async function emitRejected(client, order, { reason, extra = {} }) {
  await outbox.emit(client, {
    userId: order.user_id,
    eventType: 'ORDER_REJECTED',
    payload: {
      orderId: order.id,
      instrumentId: order.instrument_id,
      side: order.side,
      orderType: order.order_type,
      quantity: order.quantity,
      reason,
      ...extra,
    },
  });
}

/**
 * Reserves funds inside a SAVEPOINT so an INSUFFICIENT_FUNDS failure can turn
 * the pending order into a REJECTED one without poisoning the transaction.
 */
async function reserveFunds(client, order, amount, description) {
  await client.query('SAVEPOINT order_reserve');
  try {
    const movement = await walletService.reserve(
      client,
      { userId: order.user_id },
      {
        amount,
        entryType: 'ORDER_RESERVE',
        referenceType: 'order',
        referenceId: order.id,
        idempotencyKey: `order-reserve:${order.id}`,
        description,
      },
    );
    await client.query('RELEASE SAVEPOINT order_reserve');
    return movement;
  } catch (error) {
    await client.query('ROLLBACK TO SAVEPOINT order_reserve');
    await client.query('RELEASE SAVEPOINT order_reserve');
    if (error?.code === 'INSUFFICIENT_FUNDS' || error?.code === 'WALLET_NOT_FOUND') {
      return { error };
    }
    throw error;
  }
}

async function rejectPendingOrder(client, order, { reason, reservationState, now, detail = {} }) {
  const rejected = await orders.updateStatus(
    order.id,
    {
      status: 'REJECTED',
      statusReason: reason,
      reservationState,
      rejectedAt: now,
    },
    client,
  );

  await emitRejected(client, rejected, { reason, extra: detail });
  return rejected;
}

/**
 * Placement. One transaction covers: idempotency replay check -> shared
 * evaluation -> rejected order OR pending order + reservation -> optional
 * immediate execution -> outbox.
 */
export async function placeOrder({ userId, input, now = new Date() }) {
  const existing = await orders.findByClientOrderId(userId, input.clientOrderId);
  if (existing) {
    if (!sameRequest(existing, input)) throw replayConflict(existing);
    const trade = await trades.findByOrderId(existing.id);
    return {
      order: await hydrateOrder(existing),
      trade: trade ? toTradeView(trade, await instrumentById(existing.instrument_id)) : null,
      replayed: true,
    };
  }

  // Market data is read BEFORE the transaction opens: a transaction must never
  // hold a pool client while waiting on the provider, or 20 concurrent orders
  // would exhaust the pool. The snapshot is then used for the decision and the
  // fill, and the database-side checks still happen under the locks.
  const config = await getTradingConfig();
  const market = await loadMarketContext({ input, now });

  let result;
  try {
    result = await withTransaction((client) =>
      placeInTransaction(client, { userId, input, now, config, market }),
    );
  } catch (error) {
    // A concurrent request with the same (user, clientOrderId) wins the unique
    // index. Its transaction has committed by the time we see 23505, so the
    // replay can be read on a fresh connection.
    // The unique index is orders_user_client_order_key (renaming it must not
    // silently turn a replay into a 500).
    if (error?.code === '23505' && /client_order/i.test(error.constraint ?? '')) {
      const winner = await orders.findByClientOrderId(userId, input.clientOrderId);
      if (winner) {
        if (!sameRequest(winner, input)) throw replayConflict(winner);
        const trade = await trades.findByOrderId(winner.id);
        return {
          order: await hydrateOrder(winner),
          trade: trade ? toTradeView(trade, await instrumentById(winner.instrument_id)) : null,
          replayed: true,
        };
      }
    }
    throw error;
  }

  return result;
}

async function instrumentById(id) {
  return instruments.findById(id);
}

async function hydrateOrder(order) {
  const instrument = await instruments.findById(order.instrument_id);
  const trade = await trades.findByOrderId(order.id);
  return toOrderView(order, { instrument, trade });
}

async function placeInTransaction(client, { userId, input, now, config, market }) {
  // ---- shared evaluation (identical to preview) -------------------------
  const evaluated = await evaluateOrder(client, { userId, input, now, config, market });

  const placedAt = now;
  const validUntil = new Date(now.getTime() + config.pendingOrderExpiryDays * DAY_MS);

  if (!evaluated.ok) {
    const order = await insertOrder(client, {
      userId,
      instrumentId: input.instrumentId,
      side: input.side,
      orderType: input.orderType,
      quantity: Number(input.quantity),
      limitPrice: input.limitPrice ?? null,
      status: 'REJECTED',
      statusReason: evaluated.reason,
      reservationState: 'NONE',
      clientOrderId: input.clientOrderId,
      placedAt,
      validUntil,
      rejectedAt: placedAt,
    });

    await emitRejected(client, order, { reason: evaluated.reason });
    return {
      order: toOrderView(order, { instrument: evaluated.instrument }),
      trade: null,
      replayed: false,
    };
  }

  const instrument = evaluated.instrument;
  const quantity = Number(input.quantity);

  // ---- pending order with its reservation already described --------------
  // The CHECK constraint requires a PENDING order to be HELD, and
  // reserved_amount/reserved_quantity are immutable after insert, so both the
  // reservation values and the state are written with the insert. The actual
  // money/share movement happens below, inside a savepoint.
  let order = await insertOrder(client, {
    userId,
    instrumentId: input.instrumentId,
    side: input.side,
    orderType: input.orderType,
    quantity,
    limitPrice: input.limitPrice ?? null,
    status: 'PENDING',
    reservationState: 'HELD',
    reservedAmount: input.side === 'BUY' ? evaluated.requiredFunds : '0.0000',
    reservedQuantity: input.side === 'SELL' ? quantity : 0,
    clientOrderId: input.clientOrderId,
    placedAt,
    validUntil,
  });

  if (input.side === 'BUY') {
    const reserved = await reserveFunds(
      client,
      order,
      evaluated.requiredFunds,
      `Reserve for BUY ${quantity} ${instrument.symbol}`,
    );
    if (reserved.error) {
      const rejected = await rejectPendingOrder(client, order, {
        reason: 'INSUFFICIENT_FUNDS',
        reservationState: 'NONE',
        now: placedAt,
      });
      return {
        order: toOrderView(rejected, { instrument }),
        trade: null,
        replayed: false,
      };
    }
  } else {
    const holding = await holdings.ensureForUserInstrument(
      { userId, instrumentId: input.instrumentId },
      client,
    );
    const available = holding.quantity - holding.reserved_quantity;

    if (available < quantity) {
      const rejected = await rejectPendingOrder(client, order, {
        reason: 'INSUFFICIENT_SHARES',
        reservationState: 'NONE',
        now: placedAt,
      });
      return {
        order: toOrderView(rejected, { instrument }),
        trade: null,
        replayed: false,
      };
    }

    const reservedAfter = holding.reserved_quantity + quantity;
    await holdings.update(
      holding.id,
      {
        quantity: holding.quantity,
        reservedQuantity: reservedAfter,
        investedAmount: holding.invested_amount,
        buyChargesBasis: holding.buy_charges_basis,
        currentPositionId: holding.current_position_id,
      },
      client,
    );
    await holdingLedger.insert(
      {
        holdingId: holding.id,
        userId,
        instrumentId: input.instrumentId,
        entryType: 'SELL_RESERVE',
        reservedQuantityDelta: quantity,
        quantityAfter: holding.quantity,
        reservedQuantityAfter: reservedAfter,
        investedAfter: holding.invested_amount,
        buyChargesAfter: holding.buy_charges_basis,
        referenceType: 'order',
        referenceId: order.id,
        description: `Reserve ${quantity} ${instrument.symbol} for a sell order`,
      },
      client,
    );
  }

  await outbox.emit(client, {
    userId,
    eventType: 'ORDER_PLACED',
    payload: {
      orderId: order.id,
      instrumentId: order.instrument_id,
      side: order.side,
      orderType: order.order_type,
      quantity: order.quantity,
      limitPrice: order.limit_price,
      reservedAmount: order.reserved_amount,
      reservedQuantity: order.reserved_quantity,
    },
  });

  let trade = null;
  if (evaluated.expectedOutcome === 'EXECUTE_NOW') {
    const execution = await executeOrder(client, order.id, evaluated.quote, { now });
    order = execution.order;
    trade = execution.trade;
  }

  return {
    order: toOrderView(order, { instrument, trade }),
    trade: trade ? toTradeView(trade, instrument) : null,
    replayed: false,
  };
}

/**
 * EXECUTION — the only place a trade row is created. Idempotent and race-safe:
 * the order row is locked and a non-PENDING order is a no-op, plus the wallet
 * settlement is idempotent and trades are UNIQUE per order.
 *
 * Runs inside the CALLER's transaction (placement or the matching worker).
 */
export async function executeOrder(client, orderId, quote = null, { now = new Date() } = {}) {
  const order = await orders.findByIdForUpdate(orderId, client);
  if (!order) {
    throw AppError.notFound('Order not found', undefined, 'ORDER_NOT_FOUND');
  }
  if (order.status !== 'PENDING') {
    const existingTrade = await trades.findByOrderId(order.id, client);
    return { executed: false, order, trade: existingTrade, reason: 'NOT_PENDING' };
  }

  const config = await getTradingConfig(client);
  const marketStatus = getMarketStatus({ now });
  const effectiveQuote =
    quote ?? (await getTradablePrice(order.instrument_id, { now }).catch(() => null));

  if (
    !effectiveQuote ||
    !isExecutableNow({ quote: effectiveQuote, marketStatus, mode: config.mode }) ||
    !limitAllowsFill(order.side, effectiveQuote.price, order.limit_price)
  ) {
    return { executed: false, order, trade: null, reason: 'NOT_EXECUTABLE' };
  }

  const instrument = await instruments.findById(order.instrument_id, client);
  if (!instrument) {
    throw AppError.notFound('Instrument not found', undefined, 'INSTRUMENT_NOT_FOUND');
  }

  const charges = await computeCharges(client, {
    side: order.side,
    quantity: order.quantity,
    price: effectiveQuote.price,
  });

  const shaped = {
    orderId: order.id,
    userId: order.user_id,
    instrumentId: order.instrument_id,
    side: order.side,
    quantity: order.quantity,
    price: effectiveQuote.price,
    turnover: charges.turnover,
    chargeScheduleId: charges.schedule.id,
    charges,
    totalCharges: charges.totalCharges,
    netAmount: order.side === 'BUY' ? charges.netPayable : charges.netProceeds,
    priceAsOf: effectiveQuote.asOf ?? null,
    priceSource: effectiveQuote.source ?? 'QUOTE',
    executedWhileMarketClosed: !marketStatus.isOpen,
    executedAt: now,
  };

  const executed =
    order.side === 'BUY'
      ? await executeBuy(client, order, shaped, instrument)
      : await executeSell(client, order, shaped, instrument);

  return executed;
}

async function releaseReservedFunds(client, order, { now, reason }) {
  if (toDecimal(order.reserved_amount).greaterThan(0)) {
    await walletService.release(
      client,
      { userId: order.user_id },
      {
        amount: order.reserved_amount,
        entryType: 'ORDER_RELEASE',
        referenceType: 'order',
        referenceId: order.id,
        idempotencyKey: `order-release:${order.id}`,
        description: `Release reserve for ${order.side} ${order.quantity}`,
      },
    );
  }

  return rejectPendingOrder(client, order, {
    reason,
    reservationState: 'RELEASED',
    now,
  });
}

async function releaseReservedShares(client, order, holding, { now, reason }) {
  const reservedAfter = holding.reserved_quantity - order.quantity;

  await holdings.update(
    holding.id,
    {
      quantity: holding.quantity,
      reservedQuantity: reservedAfter,
      investedAmount: holding.invested_amount,
      buyChargesBasis: holding.buy_charges_basis,
      currentPositionId: holding.current_position_id,
    },
    client,
  );

  await holdingLedger.insert(
    {
      holdingId: holding.id,
      userId: order.user_id,
      instrumentId: order.instrument_id,
      entryType: 'SELL_RELEASE',
      reservedQuantityDelta: -order.quantity,
      quantityAfter: holding.quantity,
      reservedQuantityAfter: reservedAfter,
      investedAfter: holding.invested_amount,
      buyChargesAfter: holding.buy_charges_basis,
      referenceType: 'order',
      referenceId: order.id,
      description: `Release ${order.quantity} reserved shares`,
    },
    client,
  );

  return rejectPendingOrder(client, order, {
    reason,
    reservationState: 'RELEASED',
    now,
  });
}

async function executeBuy(client, order, shaped, instrument) {
  const reserved = toDecimal(order.reserved_amount);
  const netPayable = toDecimal(shaped.charges.netPayable);

  // Charges are monotonic in price, so this can only happen if the price moved
  // beyond what was reserved. Release the funds and reject — never spend more
  // than the user authorised.
  if (netPayable.greaterThan(reserved)) {
    const rejected = await releaseReservedFunds(client, order, {
      now: shaped.executedAt,
      reason: 'RESERVE_SHORTFALL',
    });
    return { executed: false, order: rejected, trade: null, reason: 'RESERVE_SHORTFALL' };
  }

  const tradeId = randomUUID();
  const excess = sub(reserved, netPayable);

  const settlement = await walletService.settle(
    client,
    { userId: order.user_id },
    {
      reservedAmount: moneyString(reserved),
      availableDelta: moneyString(excess),
      entryType: 'BUY_SETTLEMENT',
      referenceType: 'trade',
      referenceId: tradeId,
      idempotencyKey: `order-settle:${order.id}`,
      description: `Buy ${order.quantity} ${instrument.symbol} @ ${shaped.price}`,
    },
  );

  const holding = await holdings.ensureForUserInstrument(
    { userId: order.user_id, instrumentId: order.instrument_id },
    client,
  );

  let positionId = holding.current_position_id;
  if (!positionId) {
    if (holding.quantity > 0) {
      throw new AppError(
        'This holding has shares but no open position; run the trading reconciliation.',
        { statusCode: 500, code: 'POSITION_STATE_INCONSISTENT' },
      );
    }
    const position = await positions.insert(
      {
        userId: order.user_id,
        instrumentId: order.instrument_id,
        openedAt: shaped.executedAt,
      },
      client,
    );
    positionId = position.id;
  }

  const quantityAfter = holding.quantity + order.quantity;
  const investedAfter = add(holding.invested_amount, shaped.turnover);
  const chargesAfter = add(holding.buy_charges_basis, shaped.totalCharges);

  await holdings.update(
    holding.id,
    {
      quantity: quantityAfter,
      reservedQuantity: holding.reserved_quantity,
      investedAmount: moneyString(investedAfter),
      buyChargesBasis: moneyString(chargesAfter),
      currentPositionId: positionId,
    },
    client,
  );

  await positions.applyBuy(
    positionId,
    {
      quantity: order.quantity,
      turnover: shaped.turnover,
      charges: shaped.totalCharges,
    },
    client,
  );

  const holdingEntry = await holdingLedger.insert(
    {
      holdingId: holding.id,
      userId: order.user_id,
      instrumentId: order.instrument_id,
      entryType: 'BUY_FILL',
      quantityDelta: order.quantity,
      investedDelta: shaped.turnover,
      buyChargesDelta: shaped.totalCharges,
      quantityAfter,
      reservedQuantityAfter: holding.reserved_quantity,
      investedAfter: moneyString(investedAfter),
      buyChargesAfter: moneyString(chargesAfter),
      referenceType: 'trade',
      referenceId: tradeId,
      description: `Buy ${order.quantity} ${instrument.symbol} @ ${shaped.price}`,
    },
    client,
  );

  const trade = await trades.insert(
    {
      ...shaped,
      id: tradeId,
      positionId,
      walletEntryId: settlement.entry.id,
      holdingEntryId: holdingEntry.id,
    },
    client,
  );

  const executedOrder = await orders.updateStatus(
    order.id,
    {
      status: 'EXECUTED',
      reservationState: 'CONSUMED',
      executedAt: shaped.executedAt,
    },
    client,
  );

  await outbox.emit(client, {
    userId: order.user_id,
    eventType: 'ORDER_EXECUTED',
    payload: {
      orderId: order.id,
      tradeId: trade.id,
      instrumentId: order.instrument_id,
      side: order.side,
      quantity: order.quantity,
      price: trade.price,
      netAmount: trade.net_amount,
    },
  });

  return { executed: true, order: executedOrder, trade };
}

async function executeSell(client, order, shaped, instrument) {
  const holding = await holdings.ensureForUserInstrument(
    { userId: order.user_id, instrumentId: order.instrument_id },
    client,
  );

  // The share reservation was taken at placement; if it is gone the state is
  // inconsistent. Refuse to guess (reconciliation reports it).
  if (holding.quantity < order.quantity || holding.reserved_quantity < order.quantity) {
    throw new AppError(
      'This holding no longer has the shares reserved for the order; run the trading reconciliation.',
      {
        statusCode: 500,
        code: 'HOLDING_STATE_INCONSISTENT',
        details: {
          holdingId: holding.id,
          quantity: holding.quantity,
          reservedQuantity: holding.reserved_quantity,
        },
      },
    );
  }

  if (toDecimal(shaped.charges.netProceeds).lessThanOrEqualTo(0)) {
    const rejected = await releaseReservedShares(client, order, holding, {
      now: shaped.executedAt,
      reason: 'PROCEEDS_BELOW_CHARGES',
    });
    return { executed: false, order: rejected, trade: null, reason: 'PROCEEDS_BELOW_CHARGES' };
  }

  if (!holding.current_position_id) {
    throw new AppError(
      'This holding has shares but no open position; run the trading reconciliation.',
      { statusCode: 500, code: 'POSITION_STATE_INCONSISTENT' },
    );
  }

  const positionId = holding.current_position_id;
  const costBasis = costBasisForSale({
    investedAmount: holding.invested_amount,
    quantity: holding.quantity,
    sellQuantity: order.quantity,
  });
  const allocatedBuyCharges = buyChargesForSale({
    buyChargesBasis: holding.buy_charges_basis,
    quantity: holding.quantity,
    sellQuantity: order.quantity,
  });

  const grossPnl = sub(shaped.turnover, costBasis);
  const netPnl = sub(sub(grossPnl, allocatedBuyCharges), shaped.totalCharges);
  const tradeId = randomUUID();

  const settlement = await walletService.settle(
    client,
    { userId: order.user_id },
    {
      reservedAmount: '0',
      availableDelta: shaped.charges.netProceeds,
      entryType: 'SELL_SETTLEMENT',
      referenceType: 'trade',
      referenceId: tradeId,
      idempotencyKey: `order-settle:${order.id}`,
      description: `Sell ${order.quantity} ${instrument.symbol} @ ${shaped.price}`,
    },
  );

  const quantityAfter = holding.quantity - order.quantity;
  const reservedAfter = holding.reserved_quantity - order.quantity;
  const investedAfter = sub(holding.invested_amount, costBasis);
  const chargesAfter = sub(holding.buy_charges_basis, allocatedBuyCharges);
  const closing = quantityAfter === 0;

  await holdings.update(
    holding.id,
    {
      quantity: quantityAfter,
      reservedQuantity: reservedAfter,
      investedAmount: moneyString(investedAfter),
      buyChargesBasis: moneyString(chargesAfter),
      currentPositionId: closing ? null : positionId,
    },
    client,
  );

  await positions.applySell(
    positionId,
    {
      quantity: order.quantity,
      turnover: shaped.turnover,
      charges: shaped.totalCharges,
      grossPnl: moneyString(grossPnl),
      netPnl: moneyString(netPnl),
      closeAt: closing ? shaped.executedAt : null,
    },
    client,
  );

  const holdingEntry = await holdingLedger.insert(
    {
      holdingId: holding.id,
      userId: order.user_id,
      instrumentId: order.instrument_id,
      entryType: 'SELL_FILL',
      quantityDelta: -order.quantity,
      reservedQuantityDelta: -order.quantity,
      investedDelta: moneyString(costBasis.negated()),
      buyChargesDelta: moneyString(allocatedBuyCharges.negated()),
      quantityAfter,
      reservedQuantityAfter: reservedAfter,
      investedAfter: moneyString(investedAfter),
      buyChargesAfter: moneyString(chargesAfter),
      referenceType: 'trade',
      referenceId: tradeId,
      description: `Sell ${order.quantity} ${instrument.symbol} @ ${shaped.price}`,
    },
    client,
  );

  const trade = await trades.insert(
    {
      ...shaped,
      id: tradeId,
      positionId,
      walletEntryId: settlement.entry.id,
      holdingEntryId: holdingEntry.id,
      costBasis: moneyString(costBasis),
      allocatedBuyCharges: moneyString(allocatedBuyCharges),
      grossPnl: moneyString(grossPnl),
      netPnl: moneyString(netPnl),
    },
    client,
  );

  const executedOrder = await orders.updateStatus(
    order.id,
    { status: 'EXECUTED', reservationState: 'CONSUMED', executedAt: shaped.executedAt },
    client,
  );

  await outbox.emit(client, {
    userId: order.user_id,
    eventType: 'ORDER_EXECUTED',
    payload: {
      orderId: order.id,
      tradeId: trade.id,
      instrumentId: order.instrument_id,
      side: order.side,
      quantity: order.quantity,
      price: trade.price,
      netAmount: trade.net_amount,
      netPnl: trade.net_pnl,
    },
  });

  return { executed: true, order: executedOrder, trade };
}

/**
 * Cancels a PENDING order and returns whatever it held (funds or shares).
 * A terminal order is a 409; another user's order is a 404 (no IDOR leak).
 */
export async function cancelOrder({
  userId,
  orderId,
  now = new Date(),
  reason = 'USER_CANCELLED',
}) {
  const order = await withTransaction(async (client) => {
    const row = await orders.findByIdForUpdate(orderId, client);
    if (!row || row.user_id !== userId) {
      throw AppError.notFound('Order not found', undefined, 'ORDER_NOT_FOUND');
    }
    if (row.status !== 'PENDING') {
      throw AppError.conflict(
        'This order can no longer be cancelled.',
        { status: row.status },
        'ORDER_NOT_CANCELLABLE',
      );
    }

    let updated;
    if (row.side === 'BUY') {
      if (toDecimal(row.reserved_amount).greaterThan(0)) {
        await walletService.release(
          client,
          { userId },
          {
            amount: row.reserved_amount,
            entryType: 'ORDER_RELEASE',
            referenceType: 'order',
            referenceId: row.id,
            idempotencyKey: `order-release:${row.id}`,
            description: `Release reserve for cancelled order ${row.id}`,
          },
        );
      }
      updated = await orders.updateStatus(
        row.id,
        {
          status: 'CANCELLED',
          statusReason: reason,
          reservationState: 'RELEASED',
          cancelledAt: now,
        },
        client,
      );
    } else {
      const holding = await holdings.ensureForUserInstrument(
        { userId, instrumentId: row.instrument_id },
        client,
      );
      const reservedAfter = holding.reserved_quantity - row.reserved_quantity;
      if (reservedAfter < 0) {
        throw new AppError(
          'This order reserves more shares than the holding reports; run the trading reconciliation.',
          { statusCode: 500, code: 'HOLDING_STATE_INCONSISTENT' },
        );
      }

      await holdings.update(
        holding.id,
        {
          quantity: holding.quantity,
          reservedQuantity: reservedAfter,
          investedAmount: holding.invested_amount,
          buyChargesBasis: holding.buy_charges_basis,
          currentPositionId: holding.current_position_id,
        },
        client,
      );
      await holdingLedger.insert(
        {
          holdingId: holding.id,
          userId,
          instrumentId: row.instrument_id,
          entryType: 'SELL_RELEASE',
          reservedQuantityDelta: -row.reserved_quantity,
          quantityAfter: holding.quantity,
          reservedQuantityAfter: reservedAfter,
          investedAfter: holding.invested_amount,
          buyChargesAfter: holding.buy_charges_basis,
          referenceType: 'order',
          referenceId: row.id,
          description: `Release ${row.reserved_quantity} reserved shares (order cancelled)`,
        },
        client,
      );
      updated = await orders.updateStatus(
        row.id,
        {
          status: 'CANCELLED',
          statusReason: reason,
          reservationState: 'RELEASED',
          cancelledAt: now,
        },
        client,
      );
    }

    await outbox.emit(client, {
      userId,
      eventType: 'ORDER_CANCELLED',
      payload: {
        orderId: row.id,
        instrumentId: row.instrument_id,
        side: row.side,
        quantity: row.quantity,
        reason,
      },
    });

    return updated;
  });

  return hydrateOrder(order);
}

/**
 * System expiry. Same release logic as a cancellation, but skips ownership and
 * only ever acts on an order whose validity window has closed.
 */
export async function expireOrder({ orderId, now = new Date() }) {
  return withTransaction(async (client) => {
    const row = await orders.claimExpired(orderId, client);
    if (!row) return null;

    if (row.side === 'BUY') {
      // decimal.js treats +0 as positive; a zero reserve has nothing to release.
      if (toDecimal(row.reserved_amount).greaterThan(0)) {
        await walletService.release(
          client,
          { userId: row.user_id },
          {
            amount: row.reserved_amount,
            entryType: 'ORDER_RELEASE',
            referenceType: 'order',
            referenceId: row.id,
            idempotencyKey: `order-release:${row.id}`,
            description: `Release reserve for expired order ${row.id}`,
          },
        );
      }
    } else {
      const holding = await holdings.ensureForUserInstrument(
        { userId: row.user_id, instrumentId: row.instrument_id },
        client,
      );
      const reservedAfter = holding.reserved_quantity - row.reserved_quantity;
      if (reservedAfter < 0) {
        throw new AppError(
          'Expired order reserves more shares than the holding reports; run the trading reconciliation.',
          { statusCode: 500, code: 'HOLDING_STATE_INCONSISTENT' },
        );
      }
      await holdings.update(
        holding.id,
        {
          quantity: holding.quantity,
          reservedQuantity: reservedAfter,
          investedAmount: holding.invested_amount,
          buyChargesBasis: holding.buy_charges_basis,
          currentPositionId: holding.current_position_id,
        },
        client,
      );
      await holdingLedger.insert(
        {
          holdingId: holding.id,
          userId: row.user_id,
          instrumentId: row.instrument_id,
          entryType: 'SELL_RELEASE',
          reservedQuantityDelta: -row.reserved_quantity,
          quantityAfter: holding.quantity,
          reservedQuantityAfter: reservedAfter,
          investedAfter: holding.invested_amount,
          buyChargesAfter: holding.buy_charges_basis,
          referenceType: 'order',
          referenceId: row.id,
          description: `Release ${row.reserved_quantity} reserved shares (order expired)`,
        },
        client,
      );
    }

    const updated = await orders.updateStatus(
      row.id,
      {
        status: 'CANCELLED',
        statusReason: 'EXPIRED',
        reservationState: 'RELEASED',
        cancelledAt: now,
      },
      client,
    );

    await outbox.emit(client, {
      userId: row.user_id,
      eventType: 'ORDER_CANCELLED',
      payload: {
        orderId: row.id,
        instrumentId: row.instrument_id,
        side: row.side,
        quantity: row.quantity,
        reason: 'EXPIRED',
      },
    });

    return updated;
  });
}

/** One order, including its trade when it executed. 404 for another user. */
export async function getOrder({ userId, orderId }) {
  const order = await orders.findByIdForUser(orderId, userId);
  if (!order) {
    throw AppError.notFound('Order not found', undefined, 'ORDER_NOT_FOUND');
  }
  const instrument = await instruments.findById(order.instrument_id);
  const trade = await trades.findByOrderId(order.id);

  return {
    ...toOrderView(order, { instrument, trade }),
    trade: trade ? toTradeView(trade, instrument) : null,
  };
}

/**
 * Paged orders. `userId` is null on the admin path (platform-wide listing).
 */
export async function listOrders({ userId = null, query }) {
  const page = {
    status: query.status ?? null,
    side: query.side ?? null,
    instrumentId: query.instrumentId ?? null,
    from: query.from ?? null,
    to: query.to ?? null,
    order: query.order ?? 'desc',
    limit: query.pageSize,
    offset: (query.page - 1) * query.pageSize,
  };

  const [rows, total] = await Promise.all([
    orders.list({ userId, ...page }),
    orders.count({ userId, ...page }),
  ]);

  const instrumentsById = await instrumentMap(rows);
  const tradesByOrder = new Map();
  if (rows.length > 0) {
    const list = await trades.listByOrderIds(rows.map((row) => row.id));
    for (const trade of list) tradesByOrder.set(trade.order_id, trade);
  }

  return {
    data: rows.map((row) =>
      toOrderView(row, {
        instrument: instrumentsById.get(row.instrument_id) ?? null,
        trade: tradesByOrder.get(row.id) ?? null,
      }),
    ),
    meta: { page: query.page, pageSize: query.pageSize, total },
  };
}
