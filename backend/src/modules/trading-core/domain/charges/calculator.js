import { MAX_PRICE, MAX_QUANTITY, MAX_TURNOVER, MIN_PRICE } from '../../config/charges.js';
import { AppError } from '../../utils/AppError.js';
import { Decimal, round, toDecimal, toMoneyString } from '../../utils/money.js';

/**
 * PURE charge calculator — no database, no I/O, no clock.
 *
 * Rules are plain objects in the API shape:
 *   { componentCode, label, side, calcType, rate, flatAmount, minAmount,
 *     maxAmount, rounding, isGstBase, displayOrder }
 * Money fields are decimal strings; `rate` is a percentage (0.1 = 0.1%).
 *
 * Rounding happens per component, BEFORE GST is computed, so GST is charged on
 * the amounts actually billed. A percentage is clamped to its min/max (defined
 * in rupees) before rounding. PAISE rounds to 2dp, RUPEE to 0dp, both
 * ROUND_HALF_UP; GST is always rounded to paise as one amount (no CGST/SGST).
 */

const MIN_PRICE_DECIMAL = new Decimal(MIN_PRICE);
const MAX_PRICE_DECIMAL = new Decimal(MAX_PRICE);
const MAX_TURNOVER_DECIMAL = new Decimal(MAX_TURNOVER);
const ZERO = new Decimal(0);

function validationError(message, details) {
  return AppError.badRequest(message, details, 'VALIDATION_ERROR');
}

function parseQuantity(value) {
  const quantity =
    typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value.trim()) : value;

  if (!Number.isInteger(quantity)) {
    throw validationError('quantity must be a whole number between 1 and 1,000,000');
  }
  if (quantity < 1 || quantity > MAX_QUANTITY) {
    throw validationError(`quantity must be between 1 and ${MAX_QUANTITY}`, {
      maxQuantity: MAX_QUANTITY,
    });
  }
  return quantity;
}

function parsePrice(value) {
  // A JSON number is never accepted for money.
  if (typeof value !== 'string' && !Decimal.isDecimal(value)) {
    throw validationError('price must be a decimal string such as "1000.0000"');
  }

  let price;
  try {
    price = toDecimal(value);
  } catch {
    throw validationError('price must be a positive decimal such as "1000.0000"');
  }

  if (!price.isFinite() || price.lessThanOrEqualTo(0)) {
    throw validationError('price must be greater than zero');
  }
  if (price.decimalPlaces() > 4) {
    throw validationError('price must have at most 4 decimal places');
  }
  if (price.lessThan(MIN_PRICE_DECIMAL) || price.greaterThan(MAX_PRICE_DECIMAL)) {
    throw validationError(`price must be between ${MIN_PRICE} and ${MAX_PRICE}`);
  }
  return price;
}

function roundAmount(value, rounding) {
  return round(value, rounding === 'RUPEE' ? 0 : 2);
}

function ruleAmount(rule, turnover) {
  const rate = rule.rate === null || rule.rate === undefined ? null : toDecimal(rule.rate);

  if (rule.calcType === 'FLAT') {
    return {
      raw: toDecimal(rule.flatAmount),
      rounded: roundAmount(rule.flatAmount, rule.rounding),
    };
  }

  if (rule.calcType === 'PERCENT') {
    let raw = turnover.times(rate).div(100);
    const min =
      rule.minAmount === null || rule.minAmount === undefined ? null : toDecimal(rule.minAmount);
    const max =
      rule.maxAmount === null || rule.maxAmount === undefined ? null : toDecimal(rule.maxAmount);

    // Clamp in rupees before rounding, so "max ₹20" really bills ₹20.00.
    if (min !== null && raw.lessThan(min)) raw = min;
    if (max !== null && raw.greaterThan(max)) raw = max;

    return { raw, rounded: roundAmount(raw, rule.rounding) };
  }

  return { raw: ZERO, rounded: ZERO, isGst: true };
}

/**
 * @param {{ rules: object[], side: 'BUY'|'SELL', quantity: number|string, price: string|Decimal }} input
 */
export function calculateCharges({ rules, side, quantity, price }) {
  if (side !== 'BUY' && side !== 'SELL') {
    throw validationError('side must be BUY or SELL');
  }
  if (!Array.isArray(rules)) {
    throw validationError('rules must be an array');
  }

  const qty = parseQuantity(quantity);
  const unitPrice = parsePrice(price);
  const turnover = unitPrice.times(qty);

  if (turnover.greaterThan(MAX_TURNOVER_DECIMAL)) {
    throw validationError(`order value cannot exceed ${MAX_TURNOVER}`, {
      maxTurnover: MAX_TURNOVER,
    });
  }

  // Stored rows expose `code`; validation/admin input uses `componentCode`.
  const normalisedRules = rules.map((rule) => ({
    ...rule,
    componentCode: rule.componentCode ?? rule.code,
  }));

  const selected = normalisedRules
    .filter((rule) => rule.side === side || rule.side === 'BOTH')
    .map((rule, index) => ({ rule, index }))
    .sort((a, b) => Number(a.rule.displayOrder) - Number(b.rule.displayOrder) || a.index - b.index)
    .map(({ rule }) => rule);

  const gstRules = selected.filter((rule) => rule.calcType === 'GST');
  const components = selected.filter((rule) => rule.calcType !== 'GST');

  const computed = new Map();
  let gstBase = ZERO;
  let total = ZERO;

  for (const rule of components) {
    const { rounded } = ruleAmount(rule, turnover);
    computed.set(rule, rounded);
    total = total.plus(rounded);
    if (rule.isGstBase) gstBase = gstBase.plus(rounded);
  }

  if (gstRules.length > 0) {
    // A schedule may only have one GST rule (DB constraint); a malformed input
    // with several would double-charge, so reject instead of guessing.
    if (gstRules.length > 1) {
      throw validationError('a charge schedule may contain at most one GST rule');
    }
    const gstRule = gstRules[0];
    const gst = round(gstBase.times(toDecimal(gstRule.rate)).div(100), 2);
    computed.set(gstRule, gst);
    total = total.plus(gst);
  }

  const charges = selected.map((rule) => ({
    code: rule.componentCode,
    label: rule.label,
    side: rule.side,
    calcType: rule.calcType,
    rate:
      rule.calcType === 'FLAT' || rule.rate === null || rule.rate === undefined
        ? null
        : toDecimal(rule.rate).toFixed(8),
    amount: toMoneyString(computed.get(rule) ?? ZERO),
  }));

  const totalCharges = toMoneyString(total);
  const net = side === 'BUY' ? turnover.plus(total) : turnover.minus(total);
  const warnings = [];

  if (side === 'SELL' && net.lessThan(0)) {
    warnings.push({
      code: 'PROCEEDS_BELOW_CHARGES',
      message: 'The charges are higher than the order value, so this sale would return nothing.',
    });
  }

  return {
    turnover: toMoneyString(turnover),
    charges,
    gstBase: toMoneyString(gstBase),
    totalCharges,
    ...(side === 'BUY' ? { netPayable: toMoneyString(net) } : { netProceeds: toMoneyString(net) }),
    warnings,
  };
}
