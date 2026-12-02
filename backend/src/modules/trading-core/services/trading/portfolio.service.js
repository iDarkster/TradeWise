import { averagePrice } from '../../domain/trading/orderRules.js';
import * as holdingRows from '../../repositories/holding.repository.js';
import * as instruments from '../../repositories/instrument.repository.js';
import * as tradeRows from '../../repositories/trade.repository.js';
import * as ledger from '../../repositories/walletTransaction.repository.js';
import { AppError } from '../../utils/AppError.js';
import { Decimal, toDecimal, toMoneyString } from '../../utils/money.js';
import { getQuotes } from '../marketData/quote.service.js';
import { getWalletSummary } from '../wallet.service.js';
import { getTradingConfig } from './tradingConfig.service.js';

/**
 * Portfolio valuation (Module 5).
 *
 * invested_amount is the source of truth; the average price is always derived
 * (B10). Quotes arrive from ONE batched call for the whole page, never one
 * provider request per holding. Money math is decimal.js throughout.
 */

function percent(numerator, denominator) {
  if (denominator === null || denominator === undefined) return null;
  const base = toDecimal(denominator);
  if (base.isZero()) return null;
  return toDecimal(numerator).div(base).times(100).toFixed(4);
}

function toHoldingItem(row, quote) {
  const quantity = row.quantity;
  const invested = row.invested_amount;
  const price = quote?.price ?? null;
  const previousClose = quote?.previousClose ?? null;

  const currentValue = price === null ? null : toMoneyString(toDecimal(price).times(quantity));
  const unrealizedPnl =
    currentValue === null ? null : toMoneyString(toDecimal(currentValue).minus(invested));
  const dayChange =
    price === null || previousClose === null
      ? null
      : toMoneyString(toDecimal(price).minus(previousClose).times(quantity));
  const dayBase = previousClose === null ? null : toDecimal(previousClose).times(quantity);

  return {
    instrument: {
      id: row.instrument_id,
      symbol: row.symbol,
      exchange: row.exchange,
      name: row.name ?? row.symbol,
      sector: row.sector,
      currency: row.currency,
      logoUrl: row.logo_url ?? null,
    },
    quantity,
    reservedQuantity: row.reserved_quantity,
    availableQuantity: quantity - row.reserved_quantity,
    avgPrice: averagePrice({ investedAmount: invested, quantity }),
    investedAmount: invested,
    buyChargesBasis: row.buy_charges_basis,
    currentPrice: price,
    currentValue,
    unrealizedPnl,
    unrealizedPnlPercent: unrealizedPnl === null ? null : percent(unrealizedPnl, invested),
    dayChange,
    dayChangePercent: dayChange === null ? null : percent(dayChange, dayBase),
    asOf: quote?.asOf ?? null,
    isStale: quote ? quote.isStale : null,
    openedAt: row.position_opened_at ?? null,
    valuation: { currentValue, dayChange, dayBase, sector: row.sector ?? 'Other' },
  };
}

/** Loads and values every holding once; callers sort or aggregate the result. */
async function loadValuedHoldings(userId) {
  const rows = await holdingRows.listWithQuantity(userId);
  const quotes = rows.length ? await getQuotes(rows.map((row) => row.instrument_id)) : [];
  const quoteByInstrument = new Map(quotes.map((quote) => [quote.instrumentId, quote]));
  const items = rows.map((row) => toHoldingItem(row, quoteByInstrument.get(row.instrument_id)));

  const asOf = quotes.reduce(
    (latest, quote) => (!latest || quote.asOf > latest ? quote.asOf : latest),
    null,
  );

  return {
    items,
    asOf,
    isStale: quotes.some((quote) => quote.isStale),
    incompleteValuation: items.some((item) => item.currentPrice === null),
  };
}

const HOLDING_SORTS = {
  currentValue: (a, b) => compare(a.valuation.currentValue, b.valuation.currentValue),
  investedAmount: (a, b) => compare(a.investedAmount, b.investedAmount),
  unrealizedPnl: (a, b) => compare(a.unrealizedPnl, b.unrealizedPnl),
  dayChange: (a, b) => compare(a.dayChange, b.dayChange),
  quantity: (a, b) => a.quantity - b.quantity,
  symbol: (a, b) => a.instrument.symbol.localeCompare(b.instrument.symbol),
};

function compare(a, b) {
  if (a === null) return b === null ? 0 : -1;
  if (b === null) return 1;
  return toDecimal(a).comparedTo(toDecimal(b));
}

function toApiItem(item) {
  const { valuation: _valuation, ...rest } = item;
  return rest;
}

/**
 * Holdings with quantity > 0, valued from cached/refreshed quotes.
 * A missing quote yields currentPrice null and flags incompleteValuation.
 */
export async function listHoldings({ userId, sort = 'currentValue', order = 'desc' } = {}) {
  const result = await loadValuedHoldings(userId);
  const comparator = HOLDING_SORTS[sort] ?? HOLDING_SORTS.currentValue;
  const direction = order === 'asc' ? 1 : -1;

  result.items.sort(
    (a, b) =>
      comparator(a, b) * direction || a.instrument.symbol.localeCompare(b.instrument.symbol),
  );

  return {
    data: result.items.map(toApiItem),
    meta: {
      asOf: result.asOf,
      isStale: result.isStale,
      incompleteValuation: result.incompleteValuation,
      count: result.items.length,
    },
  };
}

/**
 * One holding for the trade panel. "Not held" is a normal answer (200 with
 * `holding: null`); only an unknown or inactive instrument is a 404.
 */
export async function getHoldingForInstrument({ userId, instrumentId }) {
  const instrument = await instruments.findById(instrumentId);
  if (!instrument || !instrument.is_active) {
    throw AppError.notFound('Instrument not found', undefined, 'INSTRUMENT_NOT_FOUND');
  }

  const row = await holdingRows.findWithQuantityForInstrument(userId, instrumentId);
  if (!row) return { holding: null };

  const quotes = await getQuotes([instrumentId]);
  return { holding: toApiItem(toHoldingItem(row, quotes[0] ?? null)) };
}

export async function getPortfolioSummary(userId) {
  const [valued, aggregate, wallet, config] = await Promise.all([
    loadValuedHoldings(userId),
    tradeRows.aggregateForUser(userId),
    getWalletSummary(userId),
    getTradingConfig(),
  ]);

  let currentValue = new Decimal(0);
  let investedAmount = new Decimal(0);
  let unrealizedPnl = new Decimal(0);
  let dayChange = new Decimal(0);
  let dayBase = new Decimal(0);

  for (const item of valued.items) {
    investedAmount = investedAmount.plus(item.investedAmount);
    if (item.valuation.currentValue === null) continue;
    currentValue = currentValue.plus(item.valuation.currentValue);
    unrealizedPnl = unrealizedPnl.plus(item.unrealizedPnl);
    if (item.valuation.dayChange !== null) {
      dayChange = dayChange.plus(item.valuation.dayChange);
    }
    if (item.valuation.dayBase !== null) {
      dayBase = dayBase.plus(item.valuation.dayBase);
    }
  }

  return {
    investedAmount: toMoneyString(investedAmount),
    currentValue: toMoneyString(currentValue),
    unrealizedPnl: toMoneyString(unrealizedPnl),
    unrealizedPnlPercent: percent(unrealizedPnl, investedAmount),
    dayChange: toMoneyString(dayChange),
    dayChangePercent: percent(dayChange, dayBase),
    realizedPnl: toMoneyString(aggregate.realized_pnl),
    totalChargesPaid: toMoneyString(aggregate.total_charges),
    holdingsCount: valued.items.length,
    wallet: {
      availableBalance: wallet.availableBalance,
      reservedBalance: wallet.reservedBalance,
      totalBalance: wallet.totalBalance,
    },
    netWorth: toMoneyString(toDecimal(wallet.totalBalance).plus(currentValue)),
    tradingMode: config.mode,
    asOf: valued.asOf,
    isStale: valued.isStale,
    incompleteValuation: valued.incompleteValuation,
  };
}

/**
 * Converts decimal amounts into percentages at 2dp that add up to exactly
 * 100.00, using the largest-remainder method so no rounding cent is lost.
 */
export function distributePercentages(amounts) {
  if (amounts.length === 0) return [];

  const total = amounts.reduce((sum, amount) => sum.plus(amount), new Decimal(0));
  if (total.isZero()) return amounts.map(() => '0.00');

  const parts = amounts.map((amount) => {
    const scaled = amount.div(total).times(10000);
    const floor = scaled.toDecimalPlaces(0, Decimal.ROUND_DOWN);
    return { floor, remainder: scaled.minus(floor) };
  });

  const allocated = parts.reduce((sum, part) => sum.plus(part.floor), new Decimal(0));
  let leftover = 10000 - Number(allocated.toFixed(0));

  const order = parts
    .map((part, index) => ({ index, remainder: part.remainder.toNumber() }))
    .sort((a, b) => b.remainder - a.remainder || a.index - b.index);

  const results = parts.map((part) => part.floor);
  for (let index = 0; index < order.length && leftover > 0; index += 1) {
    results[order[index].index] = results[order[index].index].plus(1);
    leftover -= 1;
  }

  return results.map((value) => value.div(100).toFixed(2));
}

/** 2dp percentage string; null when the denominator is zero. */
function percent2(numerator, denominator) {
  const base = toDecimal(denominator);
  if (base.isZero()) return null;
  return toDecimal(numerator).div(base).times(100).toFixed(2);
}

function contributorView(item) {
  return {
    instrument: {
      id: item.instrument.id,
      symbol: item.instrument.symbol,
      exchange: item.instrument.exchange,
      name: item.instrument.name,
      logoUrl: item.instrument.logoUrl ?? null,
    },
    unrealizedPnl: item.unrealizedPnl,
    unrealizedPnlPercent: percent2(item.unrealizedPnl, item.investedAmount),
  };
}

/**
 * Portfolio analysis (A3). Valuation reuses the exact same batched-quote,
 * stale/missing-price rules as the holdings page; the rest are SQL aggregates.
 */
export async function getPortfolioAnalysis(userId) {
  const [valued, totals, buyChargesOnHeldShares, startingCapital, wallet, chargeRows] =
    await Promise.all([
      loadValuedHoldings(userId),
      tradeRows.analysisTotals(userId),
      holdingRows.sumBuyChargesBasis(userId),
      ledger.sumStartingCapital(userId),
      getWalletSummary(userId),
      tradeRows.chargesByComponent(userId),
    ]);

  let investedAmount = new Decimal(0);
  let currentValue = new Decimal(0);
  let unrealizedPnl = new Decimal(0);

  for (const item of valued.items) {
    investedAmount = investedAmount.plus(item.investedAmount);
    if (item.valuation.currentValue === null) continue;
    currentValue = currentValue.plus(item.valuation.currentValue);
    unrealizedPnl = unrealizedPnl.plus(item.unrealizedPnl);
  }

  const realizedPnl = toDecimal(totals.realized_pnl);
  const totalPnlAfterCharges = realizedPnl
    .plus(unrealizedPnl)
    .minus(toDecimal(buyChargesOnHeldShares));

  const priced = valued.items.filter((item) => item.valuation.currentValue !== null);
  const ranked = [...priced].sort((a, b) =>
    toDecimal(b.unrealizedPnl).comparedTo(toDecimal(a.unrealizedPnl)),
  );

  const totalCharges = toDecimal(totals.total_charges);
  const tradedValue = toDecimal(totals.traded_value);

  return {
    asOf: valued.asOf,
    isStale: valued.isStale,
    incompleteValuation: valued.incompleteValuation,
    startingCapital: toMoneyString(startingCapital),
    investedAmount: toMoneyString(investedAmount),
    currentValue: toMoneyString(currentValue),
    unrealizedPnl: toMoneyString(unrealizedPnl),
    realizedPnl: toMoneyString(realizedPnl),
    buyChargesOnHeldShares: toMoneyString(buyChargesOnHeldShares),
    totalPnlAfterCharges: toMoneyString(totalPnlAfterCharges),
    netWorth: toMoneyString(toDecimal(wallet.totalBalance).plus(currentValue)),
    contributors: {
      top: ranked.slice(0, 3).map(contributorView),
      bottom: ranked.slice(-3).reverse().map(contributorView),
    },
    charges: {
      totalCharges: toMoneyString(totalCharges),
      byComponent: chargeRows.map((row) => ({
        code: row.code,
        label: row.label ?? row.code,
        amount: toMoneyString(row.amount),
      })),
      tradedValue: toMoneyString(tradedValue),
      chargesPercentOfTradedValue: tradedValue.isZero()
        ? null
        : totalCharges.div(tradedValue).times(100).toFixed(2),
      tradesCount: totals.trade_count,
    },
  };
}

export async function getAllocation(userId) {
  const [valued, wallet] = await Promise.all([
    loadValuedHoldings(userId),
    getWalletSummary(userId),
  ]);

  const valuedItems = valued.items.filter((item) => item.valuation.currentValue !== null);
  const cashValue = toDecimal(wallet.totalBalance);
  const holdingsValue = valuedItems.reduce(
    (sum, item) => sum.plus(item.valuation.currentValue),
    new Decimal(0),
  );
  const total = holdingsValue.plus(cashValue);

  // Weights are of the WHOLE portfolio (holdings + cash), so every published
  // percentage set adds up to exactly 100.00 including the cash line.
  const holdingPercent = distributePercentages([
    ...valuedItems.map((item) => toDecimal(item.valuation.currentValue)),
    cashValue,
  ]);

  const byHolding = valuedItems.map((item, index) => ({
    instrumentId: item.instrument.id,
    symbol: item.instrument.symbol,
    value: item.valuation.currentValue,
    weightPercent: holdingPercent[index],
  }));

  const sectorTotals = new Map();
  for (const item of valuedItems) {
    const sector = item.valuation.sector;
    sectorTotals.set(
      sector,
      (sectorTotals.get(sector) ?? new Decimal(0)).plus(item.valuation.currentValue),
    );
  }

  const sectorNames = [...sectorTotals.keys()];
  const sectorValues = sectorNames.map((sector) => sectorTotals.get(sector));
  const sectorPercent = distributePercentages([...sectorValues, cashValue]);

  const bySector = sectorNames
    .map((sector, index) => ({
      sector,
      value: toMoneyString(sectorValues[index]),
      weightPercent: sectorPercent[index],
    }))
    .sort((a, b) => toDecimal(b.value).comparedTo(toDecimal(a.value)));

  return {
    byHolding,
    bySector,
    cash: {
      value: toMoneyString(cashValue),
      weightPercent: holdingPercent[holdingPercent.length - 1],
    },
    totalValue: toMoneyString(total),
    asOf: valued.asOf,
    isStale: valued.isStale,
    incompleteValuation: valued.incompleteValuation,
  };
}

/**
 * Valuation basis for analytics: the same batched quotes and stale rules as
 * the holdings page, but a missing price is valued AT COST so a snapshot never
 * silently drops a holding. `valuationComplete` is false in that case.
 */
export async function getAnalyticsValuation(userId) {
  const [valued, wallet] = await Promise.all([
    loadValuedHoldings(userId),
    getWalletSummary(userId),
  ]);

  let holdingsValue = new Decimal(0);
  let investedAmount = new Decimal(0);
  let positionsCount = 0;

  for (const item of valued.items) {
    if (item.quantity <= 0) continue;
    positionsCount += 1;
    investedAmount = investedAmount.plus(item.investedAmount);
    holdingsValue = holdingsValue.plus(
      item.valuation.currentValue === null ? item.investedAmount : item.valuation.currentValue,
    );
  }

  return {
    walletTotal: toMoneyString(wallet.totalBalance),
    holdingsValue: toMoneyString(holdingsValue),
    investedAmount: toMoneyString(investedAmount),
    positionsCount,
    valuationComplete: !valued.incompleteValuation,
    asOf: valued.asOf,
    isStale: valued.isStale,
  };
}
