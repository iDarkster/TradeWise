import {
  CHARGE_CALC_TYPES,
  CHARGE_COMPONENTS,
  CHARGE_ROUNDINGS,
  CHARGE_SIDES,
  MAX_FLAT_AMOUNT,
  MAX_PERCENT_RATE,
} from '../../config/charges.js';
import { AppError } from '../../utils/AppError.js';
import { toDecimal, toMoneyString } from '../../utils/money.js';

/**
 * Cross-field rule validation and normalisation (the piece zod cannot express:
 * uniqueness, GST shape, sanity caps). Returns rules normalised to the column
 * precision: rates at 8dp, money at 4dp.
 */

const RATE_PATTERN = /^\d{1,3}(\.\d{1,8})?$/;
const MONEY_PATTERN = /^\d{1,14}(\.\d{1,4})?$/;

function ruleError(message, index, field) {
  return AppError.badRequest(
    message,
    [{ path: `rules[${index}]${field ? `.${field}` : ''}`, message }],
    'VALIDATION_ERROR',
  );
}

function parseText(value, label, index, field) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw ruleError(`${label} must be a decimal string`, index, field);
  }
  return value.trim();
}

function parseRate(value, label, index, field, { max }) {
  const text = parseText(value, label, index, field);
  if (!RATE_PATTERN.test(text)) {
    throw ruleError(
      `${label} must be a decimal string with at most 8 decimal places`,
      index,
      field,
    );
  }
  const rate = toDecimal(text);
  if (rate.lessThan(0) || rate.greaterThan(max)) {
    throw ruleError(`${label} must be between 0 and ${max}`, index, field);
  }
  return rate.toFixed(8);
}

function parseMoney(value, label, index, field, { allowZero = true, max = null } = {}) {
  const text = parseText(value, label, index, field);
  if (!MONEY_PATTERN.test(text)) {
    throw ruleError(
      `${label} must be a decimal string with at most 4 decimal places`,
      index,
      field,
    );
  }
  const amount = toDecimal(text);
  if (!allowZero && amount.isZero()) {
    throw ruleError(`${label} must be greater than zero`, index, field);
  }
  if (max !== null && amount.greaterThan(max)) {
    throw ruleError(`${label} cannot exceed ${max}`, index, field);
  }
  return toMoneyString(amount);
}

function normaliseRule(rule, index) {
  if (!rule || typeof rule !== 'object') {
    throw ruleError('Each charge rule must be an object', index);
  }

  const componentCode = rule.componentCode;
  if (!CHARGE_COMPONENTS.includes(componentCode)) {
    throw ruleError(
      `componentCode must be one of ${CHARGE_COMPONENTS.join(', ')}`,
      index,
      'componentCode',
    );
  }

  const label = typeof rule.label === 'string' ? rule.label.trim() : '';
  if (label.length < 1 || label.length > 80) {
    throw ruleError('label must be between 1 and 80 characters', index, 'label');
  }

  const side = rule.side;
  if (!CHARGE_SIDES.includes(side)) {
    throw ruleError(`side must be one of ${CHARGE_SIDES.join(', ')}`, index, 'side');
  }

  const calcType = rule.calcType;
  if (!CHARGE_CALC_TYPES.includes(calcType)) {
    throw ruleError(`calcType must be one of ${CHARGE_CALC_TYPES.join(', ')}`, index, 'calcType');
  }

  if ((componentCode === 'GST') !== (calcType === 'GST')) {
    throw ruleError('Only the GST component may use calcType GST, and it must', index, 'calcType');
  }
  if (componentCode === 'GST' && side !== 'BOTH') {
    throw ruleError('The GST rule must apply to BOTH sides', index, 'side');
  }

  const rounding = rule.rounding ?? 'PAISE';
  if (!CHARGE_ROUNDINGS.includes(rounding)) {
    throw ruleError(`rounding must be one of ${CHARGE_ROUNDINGS.join(', ')}`, index, 'rounding');
  }

  const isGstBase = rule.isGstBase ?? false;
  if (typeof isGstBase !== 'boolean') {
    throw ruleError('isGstBase must be a boolean', index, 'isGstBase');
  }
  if (componentCode === 'GST' && isGstBase) {
    throw ruleError('The GST rule cannot itself be a GST base', index, 'isGstBase');
  }

  const displayOrder = rule.displayOrder;
  if (!Number.isInteger(displayOrder) || displayOrder < 1 || displayOrder > 99) {
    throw ruleError('displayOrder must be a whole number between 1 and 99', index, 'displayOrder');
  }

  let rate = null;
  let flatAmount = null;
  let minAmount = null;
  let maxAmount = null;

  if (calcType === 'PERCENT') {
    rate = parseRate(rule.rate, 'rate', index, 'rate', { max: MAX_PERCENT_RATE });

    if (rule.minAmount !== undefined && rule.minAmount !== null) {
      minAmount = parseMoney(rule.minAmount, 'minAmount', index, 'minAmount');
    }
    if (rule.maxAmount !== undefined && rule.maxAmount !== null) {
      maxAmount = parseMoney(rule.maxAmount, 'maxAmount', index, 'maxAmount');
    }
    if (minAmount !== null && maxAmount !== null && toDecimal(minAmount).greaterThan(maxAmount)) {
      throw ruleError('minAmount cannot be greater than maxAmount', index, 'minAmount');
    }
  } else if (calcType === 'FLAT') {
    if (rule.rate !== undefined && rule.rate !== null) {
      throw ruleError('A FLAT rule must not define a rate', index, 'rate');
    }
    flatAmount = parseMoney(rule.flatAmount, 'flatAmount', index, 'flatAmount', {
      max: MAX_FLAT_AMOUNT,
    });
    if (rule.minAmount !== undefined && rule.minAmount !== null) {
      throw ruleError('Only PERCENT rules may define a minimum amount', index, 'minAmount');
    }
    if (rule.maxAmount !== undefined && rule.maxAmount !== null) {
      throw ruleError('Only PERCENT rules may define a maximum amount', index, 'maxAmount');
    }
  } else {
    // GST
    rate = parseRate(rule.rate, 'rate', index, 'rate', { max: 100 });
    if (rule.minAmount !== undefined && rule.minAmount !== null) {
      throw ruleError('A GST rule cannot define a minimum amount', index, 'minAmount');
    }
    if (rule.maxAmount !== undefined && rule.maxAmount !== null) {
      throw ruleError('A GST rule cannot define a maximum amount', index, 'maxAmount');
    }
    if (rule.flatAmount !== undefined && rule.flatAmount !== null) {
      throw ruleError('A GST rule cannot define a flat amount', index, 'flatAmount');
    }
  }

  return {
    componentCode,
    label,
    side,
    calcType,
    rate,
    flatAmount,
    minAmount,
    maxAmount,
    rounding,
    isGstBase,
    displayOrder,
  };
}

/**
 * @param {object[]} input
 * @returns {object[]} normalised rules, safe to insert
 */
export function validateRuleSet(input) {
  if (!Array.isArray(input) || input.length === 0) {
    throw AppError.badRequest(
      'A charge schedule must contain at least one rule',
      [{ path: 'rules', message: 'At least one rule is required' }],
      'VALIDATION_ERROR',
    );
  }

  const rules = input.map((rule, index) => normaliseRule(rule, index));

  const codeKeys = new Set();
  const orderKeys = new Set();
  let gstCount = 0;

  for (const [index, rule] of rules.entries()) {
    const codeKey = `${rule.componentCode}:${rule.side}`;
    if (codeKeys.has(codeKey)) {
      throw ruleError(
        `${rule.componentCode} is already defined for ${rule.side}`,
        index,
        'componentCode',
      );
    }
    codeKeys.add(codeKey);

    if (orderKeys.has(rule.displayOrder)) {
      throw ruleError('displayOrder must be unique within a schedule', index, 'displayOrder');
    }
    orderKeys.add(rule.displayOrder);

    if (rule.calcType === 'GST') gstCount += 1;
  }

  if (gstCount > 1) {
    throw AppError.badRequest(
      'A charge schedule may contain at most one GST rule',
      [{ path: 'rules', message: 'Exactly one GST rule is allowed' }],
      'VALIDATION_ERROR',
    );
  }

  return rules;
}
