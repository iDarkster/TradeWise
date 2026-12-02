const EM_DASH = '—';

const currencyFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const compactCurrencyFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  notation: 'compact',
  maximumFractionDigits: 2,
});

function toNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  const numeric = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(numeric) ? numeric : null;
}

function numberFormatter(options) {
  return new Intl.NumberFormat('en-IN', options);
}

const integerFormatter = numberFormatter();
const twoDecimalFormatter = numberFormatter({
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** ₹ grouping with lakh/crore separators, e.g. 1234567.5 -> ₹12,34,567.50 */
export function formatCurrency(value, { compact = false } = {}) {
  const numeric = toNumber(value);
  if (numeric === null) return EM_DASH;
  return (compact ? compactCurrencyFormatter : currencyFormatter).format(numeric);
}

/** Plain number with optional fixed decimal places (0 by default). */
export function formatNumber(value, digits = 0) {
  const numeric = toNumber(value);
  if (numeric === null) return EM_DASH;
  if (digits === 2) return twoDecimalFormatter.format(numeric);
  if (!digits) return integerFormatter.format(numeric);
  return numberFormatter({
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(numeric);
}

/** Whole share quantity with Indian grouping, e.g. 125000 -> "1,25,000". */
export function formatQuantity(value) {
  const numeric = toNumber(value);
  if (numeric === null) return EM_DASH;
  return integerFormatter.format(numeric);
}

/** Percentage value without the % sign handling, e.g. 12.5 -> "12.50%" */
export function formatPercent(value, digits = 2) {
  const numeric = toNumber(value);
  if (numeric === null) return EM_DASH;
  return `${formatNumber(numeric, digits)}%`;
}

const priceDisplayFormatter = numberFormatter({
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Indian grouping with 2dp; `showCurrency:false` is for index levels. */
export function formatPrice(value, { currency = 'INR', showCurrency = true } = {}) {
  const numeric = toNumber(value);
  if (numeric === null) return EM_DASH;
  const amount = priceDisplayFormatter.format(numeric);
  if (!showCurrency) return amount;
  if (currency === 'INR') return `₹${amount}`;
  const symbol = currency === 'USD' ? '$' : `${currency} `;
  return `${symbol}${amount}`;
}

const VOLUME_UNITS = [
  { threshold: 1e7, divisor: 1e7, suffix: 'Cr' },
  { threshold: 1e5, divisor: 1e5, suffix: 'L' },
  { threshold: 1e3, divisor: 1e3, suffix: 'K' },
];

/** Indian compact volume, e.g. 1240000 -> "12.4L", 12000000 -> "1.2Cr". */
export function formatVolume(value) {
  const numeric = toNumber(value);
  if (numeric === null) return EM_DASH;
  const absolute = Math.abs(numeric);
  for (const unit of VOLUME_UNITS) {
    if (absolute >= unit.threshold) {
      const scaled = numeric / unit.divisor;
      const text = scaled.toFixed(1).replace(/\.0$/, '');
      return `${text}${unit.suffix}`;
    }
  }
  return integerFormatter.format(numeric);
}

const IST_TIME_FORMATTER = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

const IST_DATE_FORMATTER = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata',
  day: '2-digit',
  month: 'short',
});

/** "As of 15:30 IST, 21 Nov" for a provider timestamp. */
export function formatAsOf(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (!value || Number.isNaN(date.getTime())) return EM_DASH;
  return `As of ${IST_TIME_FORMATTER.format(date)} IST, ${IST_DATE_FORMATTER.format(date)}`;
}

/** Indian compact notation, e.g. 1250000 -> "12.5L" */
export function formatCompact(value) {
  const numeric = toNumber(value);
  if (numeric === null) return EM_DASH;
  return new Intl.NumberFormat('en-IN', {
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(numeric);
}

export { EM_DASH };
