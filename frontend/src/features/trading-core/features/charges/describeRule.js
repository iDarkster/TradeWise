import { formatCurrency } from '../../lib/format.js';

/**
 * One pure formatter for "How it's calculated" in the schedule table and any
 * future reuse. The GST description is derived from the rules flagged
 * `isGstBase`, so changing a schedule changes the sentence automatically.
 */

const NOUNS = {
  BROKERAGE: 'brokerage',
  STT: 'STT',
  EXCHANGE_TXN: 'exchange charges',
  SEBI_FEE: 'SEBI fee',
  STAMP_DUTY: 'stamp duty',
  DP_CHARGES: 'DP charges',
};

/** "0.10000000" -> "0.1", "18.00000000" -> "18". */
function formatRate(value) {
  const text = String(value ?? '').trim();
  if (!text.includes('.')) return text;
  return text.replace(/0+$/, '').replace(/\.$/, '');
}

/** "₹5.00" -> "₹5" but "₹13.50" stays. */
function formatRupee(value) {
  return formatCurrency(value).replace(/\.00$/, '');
}

export function describeRule(rule, rules = []) {
  if (!rule) return '';

  if (rule.calcType === 'GST') {
    const nouns = rules
      .filter((other) => other.isGstBase && other.code !== 'GST')
      .map((other) => NOUNS[other.code] ?? String(other.label ?? '').toLowerCase());
    const base = nouns.length > 0 ? nouns.join(' + ') : 'GST-applicable charges';
    return `${formatRate(rule.rate)}% of ${base}`;
  }

  if (rule.calcType === 'FLAT') {
    return `${formatRupee(rule.flatAmount)} flat per order`;
  }

  const parts = [`${formatRate(rule.rate)}% of order value`];
  if (rule.minAmount !== null && rule.minAmount !== undefined) {
    parts.push(`min ${formatRupee(rule.minAmount)}`);
  }
  if (rule.maxAmount !== null && rule.maxAmount !== undefined) {
    parts.push(`max ${formatRupee(rule.maxAmount)}`);
  }
  return parts.join(', ');
}
