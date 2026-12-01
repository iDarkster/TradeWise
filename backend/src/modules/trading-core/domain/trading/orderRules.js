import { AppError } from '../../utils/AppError.js';
import { Decimal, round, toDecimal, toMoneyString } from '../../utils/money.js';

/**
 * PURE trading rules. No database, no clock, no I/O — every decision is a
 * function of its arguments, which is what lets the preview endpoint and the
 * real placement share one implementation and stay identical.
 */

/**
 * B2: an order can execute right now only when a quote exists, the quote is not
 * stale, and either the platform is in PRACTICE mode (simulated execution is
 * always allowed) or the NSE session is actually open.
 */
export function isExecutableNow({ quote, marketStatus, mode }) {
  if (!quote) return false;
  if (quote.isStale) return false;
  if (mode === 'REALISTIC' && !marketStatus.isOpen) return false;
  return true;
}

/**
 * B3: a LIMIT order only fills at an acceptable price, and when it does it
 * fills at the QUOTE price (price improvement is passed to the user).
 */
export function limitAllowsFill(side, quotePrice, limitPrice) {
  if (limitPrice === null || limitPrice === undefined) return true;
  const price = toDecimal(quotePrice);
  const limit = toDecimal(limitPrice);
  return side === 'BUY' ? price.lessThanOrEqualTo(limit) : price.greaterThanOrEqualTo(limit);
}

/** B4 step 4: the limit price must sit within +/- priceBandPercent of the quote. */
export function priceBandBounds(referencePrice, bandPercent) {
  const price = toDecimal(referencePrice);
  const band = toDecimal(bandPercent);
  const delta = price.times(band).div(100);
  return {
    min: toMoneyString(Decimal.max(price.minus(delta), new Decimal('0.0001'))),
    max: toMoneyString(price.plus(delta)),
  };
}

export function isWithinPriceBand(price, referencePrice, bandPercent) {
  const { min, max } = priceBandBounds(referencePrice, bandPercent);
  const value = toDecimal(price);
  return value.greaterThanOrEqualTo(min) && value.lessThanOrEqualTo(max);
}

/**
 * Cost basis released by a sale. Sold shares carry invested_amount pro rata;
 * when the whole holding is sold the remaining amount is used exactly, so
 * repeated sales of `invested / quantity` never leave a rounding residue.
 */
export function costBasisForSale({ investedAmount, quantity, sellQuantity }) {
  const total = toDecimal(investedAmount);
  if (quantity <= 0) return new Decimal(0);
  if (sellQuantity >= quantity) return total;
  return round(total.times(sellQuantity).div(quantity), 4);
}

/** Same pro-rata rule for the buy-side charges attached to the held shares. */
export function buyChargesForSale({ buyChargesBasis, quantity, sellQuantity }) {
  const total = toDecimal(buyChargesBasis);
  if (quantity <= 0) return new Decimal(0);
  if (sellQuantity >= quantity) return total;
  return round(total.times(sellQuantity).div(quantity), 4);
}

/** Derived display value; invested_amount stays the source of truth (B10). */
export function averagePrice({ investedAmount, quantity }) {
  if (!quantity) return '0.0000';
  return toMoneyString(toDecimal(investedAmount).div(quantity));
}

/**
 * Business failures become HTTP 201 with order.status REJECTED, but a missing
 * quote (503) or an unknown instrument (404) is a real API error because no
 * order could sensibly be recorded.
 */
export function assertNoQuoteError() {
  return new AppError('Market data is temporarily unavailable', {
    statusCode: 503,
    code: 'MARKET_DATA_UNAVAILABLE',
  });
}
