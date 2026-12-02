import Decimal from 'decimal.js';

/**
 * Money handling rule: never use JS floats for currency. All money values are
 * decimal.js Decimals internally and fixed 4-decimal strings at boundaries
 * (NUMERIC(18,4) in PostgreSQL).
 */
export const MONEY_DP = 4;

const D = Decimal.clone({
  precision: 28,
  rounding: Decimal.ROUND_HALF_UP,
  toExpNeg: -30,
  toExpPos: 30,
});

/** Coerce a string/number/Decimal into a Decimal. */
export function toDecimal(value) {
  if (value instanceof Decimal || value instanceof D) return new D(value);
  if (value === null || value === undefined || value === '') {
    throw new TypeError('A numeric value is required for money operations');
  }
  return new D(value);
}

/** Sum of all arguments, unrounded until serialisation. */
export function add(...values) {
  return values.reduce((total, value) => total.plus(toDecimal(value)), new D(0));
}

/** a - b, unrounded until serialisation. */
export function sub(a, b) {
  return toDecimal(a).minus(toDecimal(b));
}

/** a * b, unrounded until serialisation. */
export function mul(a, b) {
  return toDecimal(a).times(toDecimal(b));
}

/** Round half-up to `dp` decimal places (default 4 = NUMERIC(18,4)). */
export function round(value, dp = MONEY_DP) {
  return toDecimal(value).toDecimalPlaces(dp, Decimal.ROUND_HALF_UP);
}

/** Fixed 4-decimal string, safe to send to a NUMERIC(18,4) column or the API. */
export function toMoneyString(value, dp = MONEY_DP) {
  return round(value, dp).toFixed(dp);
}

/** Alias kept explicit for call sites that hand values to PostgreSQL. */
export const toString = toMoneyString;

export { D as Decimal };
