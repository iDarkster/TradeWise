import { REJECTION_MESSAGES, TRADING_MODES } from '../../config/trading.js';
import {
  isExecutableNow,
  isWithinPriceBand,
  limitAllowsFill,
  priceBandBounds,
} from '../../domain/trading/orderRules.js';
import * as holdings from '../../repositories/holding.repository.js';
import * as instruments from '../../repositories/instrument.repository.js';
import * as orders from '../../repositories/order.repository.js';
import * as wallets from '../../repositories/wallet.repository.js';
import { pool } from '../../db/pool.js';
import { getMarketStatus } from '../marketData/marketClock.service.js';
import { getTradablePrice } from '../marketData/quote.service.js';
import { computeCharges } from '../chargeSchedule.service.js';
import { AppError } from '../../utils/AppError.js';
import { toDecimal, toMoneyString } from '../../utils/money.js';
import { getTradingConfig } from './tradingConfig.service.js';

/**
 * THE SHARED ORDER EVALUATOR — used by POST /api/orders/preview and by
 * POST /api/orders. It performs NO writes, so preview can never diverge from a
 * real placement: both run this exact function and then placement persists the
 * outcome.
 *
 * The checks run in the order fixed by the trading rules:
 *   1. schema            (zod, at the route; a failure writes nothing)
 *   2. instrument        INSTRUMENT_NOT_TRADABLE
 *   3. price             PRICE_UNAVAILABLE  (MARKET also needs a fresh quote)
 *   4. price band        PRICE_OUT_OF_RANGE
 *   5. order value       ORDER_VALUE_LIMIT
 *   6. pending orders    TOO_MANY_PENDING_ORDERS
 *   7. market state      MARKET_CLOSED
 *   8. proceeds          PROCEEDS_BELOW_CHARGES
 *   9. funds / shares    INSUFFICIENT_FUNDS / INSUFFICIENT_SHARES
 *
 * A rejection is a business outcome (HTTP 201 + REJECTED order), not an API
 * error. Only a missing instrument (404) or unavailable market data (503) is an
 * error, because no order could sensibly be recorded for it.
 */

/**
 * Loads the market snapshot an order decision is based on: the instrument row
 * and (only when it is tradable) the tradable price.
 *
 * This is deliberately separate from evaluateOrder: placement calls it
 * BEFORE opening its transaction, so a transaction never holds a pool client
 * while waiting on market data (which would starve the pool under load). The
 * quote is a snapshot; the database-side checks still run inside the
 * transaction.
 */
export async function loadMarketContext({ input, now = new Date(), client = pool }) {
  const instrument = await instruments.findById(input.instrumentId, client);
  if (!instrument) {
    throw AppError.notFound('Instrument not found', undefined, 'INSTRUMENT_NOT_FOUND');
  }

  const tradable =
    instrument.is_active && instrument.is_tradable && instrument.instrument_type === 'equity';
  if (!tradable) {
    return { instrument, quote: null, marketStatus: getMarketStatus({ now }) };
  }

  let quote = null;
  try {
    quote = await getTradablePrice(input.instrumentId, { now });
  } catch (error) {
    if (error?.code !== 'INSTRUMENT_NOT_FOUND' && error?.code !== 'MARKET_DATA_UNAVAILABLE') {
      throw error;
    }
    quote = null;
  }

  return { instrument, quote, marketStatus: getMarketStatus({ now }) };
}

function rejected(reason, facts = {}) {
  return {
    ok: false,
    reason,
    message: REJECTION_MESSAGES[reason] ?? 'This order could not be placed.',
    ...facts,
  };
}

function parseQuantity(value) {
  const quantity =
    typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value.trim()) : value;
  return quantity;
}

export async function evaluateOrder(
  client,
  { userId, input, now = new Date(), config = null, market = null },
) {
  if (!TRADING_MODES.includes((config ?? {}).mode ?? 'PRACTICE')) {
    throw AppError.conflict('Trading is misconfigured.', undefined, 'TRADING_CONFIG_INVALID');
  }

  const settings = config ?? (await getTradingConfig(client));
  const snapshot = market ?? (await loadMarketContext({ input, now, client }));
  const marketStatus = snapshot.marketStatus;
  const quantity = parseQuantity(input.quantity);

  const facts = {
    side: input.side,
    orderType: input.orderType,
    quantity,
    tradingMode: settings.mode,
    marketState: marketStatus.state,
    marketOpen: marketStatus.isOpen,
  };

  // 2. Instrument exists, is active, tradable and an equity.
  const instrumentRow = snapshot.instrument;
  const tradable =
    instrumentRow.is_active &&
    instrumentRow.is_tradable &&
    instrumentRow.instrument_type === 'equity';
  if (!tradable) {
    return rejected('INSTRUMENT_NOT_TRADABLE', { ...facts, instrument: instrumentRow });
  }

  // 3. A usable price. MARKET orders need a non-stale quote; LIMIT orders may
  //    queue against a stale one (the matching run re-checks freshness).
  const quote = snapshot.quote;
  if (!quote) {
    return rejected('PRICE_UNAVAILABLE', { ...facts, instrument: instrumentRow });
  }
  if (input.orderType === 'MARKET' && quote.isStale) {
    return rejected('PRICE_UNAVAILABLE', {
      ...facts,
      instrument: instrumentRow,
      referencePrice: quote.price,
      priceAsOf: quote.asOf,
      isStale: true,
    });
  }

  const referencePrice = quote.price;
  const baseFacts = {
    ...facts,
    instrument: instrumentRow,
    quote,
    referencePrice,
    priceAsOf: quote.asOf,
    isStale: quote.isStale,
  };

  // 4. A LIMIT price must sit inside the configured band around the quote.
  if (input.orderType === 'LIMIT') {
    const within = isWithinPriceBand(input.limitPrice, referencePrice, settings.priceBandPercent);
    if (!within) {
      return rejected('PRICE_OUT_OF_RANGE', {
        ...baseFacts,
        priceBand: priceBandBounds(referencePrice, settings.priceBandPercent),
      });
    }
  }

  // 5. qty x reference price must stay under the platform cap.
  const orderValue = toDecimal(referencePrice).times(quantity);
  if (orderValue.greaterThan(toDecimal(settings.maxOrderValue))) {
    return rejected('ORDER_VALUE_LIMIT', {
      ...baseFacts,
      orderValue: toMoneyString(orderValue),
      maxOrderValue: settings.maxOrderValue,
    });
  }

  // 6. Too many live pending orders.
  const pendingCount = await orders.countPendingForUser(userId, client);
  if (pendingCount >= settings.maxPendingOrdersPerUser) {
    return rejected('TOO_MANY_PENDING_ORDERS', {
      ...baseFacts,
      pendingOrders: pendingCount,
      maxPendingOrders: settings.maxPendingOrdersPerUser,
    });
  }

  // 7. REALISTIC mode only trades a live session; a LIMIT order may still queue.
  if (settings.mode === 'REALISTIC' && !marketStatus.isOpen && input.orderType === 'MARKET') {
    return rejected('MARKET_CLOSED', baseFacts);
  }

  const executableNow =
    isExecutableNow({ quote, marketStatus, mode: settings.mode }) &&
    limitAllowsFill(input.side, quote.price, input.limitPrice ?? null);

  /**
   * B5: a BUY always reserves at P = limitPrice (LIMIT) or the quote price
   * (MARKET) — even when it fills immediately at a better price, which is what
   * makes the refund path meaningful. A SELL quotes its proceeds at the price
   * it would trade at, or at its limit while it waits.
   */
  const reservePrice = input.orderType === 'LIMIT' ? input.limitPrice : quote.price;
  const decisionPrice =
    input.side === 'BUY'
      ? reservePrice
      : executableNow || input.orderType === 'MARKET'
        ? quote.price
        : input.limitPrice;

  const charges = await computeCharges(client, {
    side: input.side,
    quantity,
    price: decisionPrice,
  });

  const warnings = [...charges.warnings];

  if (executableNow && !marketStatus.isOpen && settings.mode === 'PRACTICE') {
    warnings.push({
      code: 'EXECUTING_WHILE_MARKET_CLOSED',
      message:
        'The market is closed. This practice order will execute at the latest available price.',
    });
  }
  if (!executableNow && quote.isStale) {
    warnings.push({
      code: 'STALE_PRICE_PENDING',
      message: 'The latest price is stale, so this order will wait for a fresh quote.',
    });
  }

  const shared = {
    ...baseFacts,
    instrument: instrumentRow,
    executableNow,
    expectedOutcome: executableNow ? 'EXECUTE_NOW' : 'PENDING',
    decisionPrice,
    reservePrice,
    charges,
    turnover: charges.turnover,
    scheduleId: charges.schedule.id,
    warnings,
    tradingConfig: settings,
  };

  // 8. A sell must return something after charges.
  if (input.side === 'SELL' && toDecimal(charges.netProceeds).lessThanOrEqualTo(0)) {
    return rejected('PROCEEDS_BELOW_CHARGES', { ...shared, rejection: 'PROCEEDS_BELOW_CHARGES' });
  }

  // 9. Funds for a BUY, unreserved shares for a SELL.
  if (input.side === 'BUY') {
    const wallet = await wallets.findByUserId(userId, client);
    const availableFunds = wallet?.available_balance ?? '0.0000';
    const requiredFunds = charges.netPayable;

    if (toDecimal(requiredFunds).greaterThan(toDecimal(availableFunds))) {
      return rejected('INSUFFICIENT_FUNDS', {
        ...shared,
        requiredFunds,
        availableFunds,
      });
    }

    return {
      ok: true,
      ...shared,
      expectedOutcome: executableNow ? 'EXECUTE_NOW' : 'PENDING',
      requiredFunds,
      availableFunds,
      requiredQuantity: 0,
      availableQuantity: 0,
      reservePrice,
    };
  }

  const holding = await holdings.findByUserInstrument(userId, input.instrumentId, client);
  const availableQuantity = holding ? holding.quantity - holding.reserved_quantity : 0;
  if (availableQuantity < quantity) {
    return rejected('INSUFFICIENT_SHARES', {
      ...shared,
      requiredQuantity: quantity,
      availableQuantity,
      requiredFunds: '0.0000',
      availableFunds: '0.0000',
    });
  }

  return {
    ok: true,
    ...shared,
    expectedOutcome: executableNow ? 'EXECUTE_NOW' : 'PENDING',
    requiredQuantity: quantity,
    availableQuantity,
    requiredFunds: '0.0000',
    availableFunds: '0.0000',
    reservePrice,
  };
}
