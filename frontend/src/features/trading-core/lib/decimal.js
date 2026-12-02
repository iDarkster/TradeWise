/**
 * Decimal-safe helpers for money strings.
 *
 * The API sends money as decimal strings and the browser must never turn them
 * into binary floats for arithmetic. Every value is parsed into a BigInt of
 * 1/10,000 units (the database's NUMERIC(18,4) scale) and all operations stay
 * integer-exact. Rounding is half-up, matching the server's decimal.js default.
 */
const SCALE = 4;
const FACTOR = 10n ** BigInt(SCALE);

function pow10(exponent) {
  return 10n ** BigInt(exponent);
}

function divRound(numerator, denominator) {
  if (denominator === 0n) throw new Error('Division by zero');
  const negative = numerator < 0n !== denominator < 0n;
  const absNumerator = numerator < 0n ? -numerator : numerator;
  const absDenominator = denominator < 0n ? -denominator : denominator;
  const quotient = (absNumerator * 2n + absDenominator) / (absDenominator * 2n);
  return negative ? -quotient : quotient;
}

/** Parses a decimal string into scaled BigInt units; invalid input is null. */
export function toScaled(value) {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  if (!/^-?\d+(\.\d+)?$/.test(text)) return null;

  const negative = text.startsWith('-');
  const [whole, fraction = ''] = (negative ? text.slice(1) : text).split('.');
  const padded = `${fraction}0000`.slice(0, SCALE);
  const remainder = fraction.slice(SCALE);
  let scaled = BigInt(whole) * FACTOR + BigInt(padded || '0');

  if (remainder) {
    const nextDigit = Number(remainder[0]);
    if (nextDigit >= 5) scaled += 1n;
  }
  return negative ? -scaled : scaled;
}

/**
 * Formats scaled (1/10,000) BigInt units as a plain decimal string with `dp`
 * decimals. Rounding to fewer decimals divides first, then formats with the
 * matching unit so `fromScaled(toScaled('12.3456'), 2)` is "12.35".
 */
export function fromScaled(scaled, dp = SCALE) {
  if (scaled === null || scaled === undefined) return null;
  let value = scaled;
  if (dp < SCALE) {
    value = divRound(value, pow10(SCALE - dp));
  }
  const unit = pow10(dp);
  const negative = value < 0n;
  const abs = negative ? -value : value;
  const whole = abs / unit;
  const fraction = String(abs % unit).padStart(dp, '0');
  const text = dp > 0 ? `${whole}.${fraction}` : String(whole);
  return negative ? `-${text}` : text;
}

export function compareDecimal(a, b) {
  const left = toScaled(a);
  const right = toScaled(b);
  if (left === null || right === null) return null;
  if (left === right) return 0;
  return left < right ? -1 : 1;
}

export function addDecimal(a, b) {
  const left = toScaled(a) ?? 0n;
  const right = toScaled(b) ?? 0n;
  return fromScaled(left + right);
}

export function subtractDecimal(a, b) {
  const left = toScaled(a) ?? 0n;
  const right = toScaled(b) ?? 0n;
  return fromScaled(left - right);
}

/** value x integer, exactly (used for quantity x price). */
export function multiplyByInteger(value, integer) {
  const scaled = toScaled(value);
  const count = Number(integer);
  if (scaled === null || !Number.isFinite(count)) return null;
  return fromScaled(scaled * BigInt(Math.trunc(count)));
}

/**
 * The allowed LIMIT price range around a reference price, ± bandPercent.
 * Mirrors the server's `priceBandBounds` (4dp, minimum 0.0001).
 */
export function priceBandBounds(referencePrice, bandPercent) {
  const price = toScaled(referencePrice);
  const band = toScaled(bandPercent);
  if (price === null || band === null) return { min: null, max: null };

  const million = 1_000_000n;
  const low = divRound(price * (million - band), million);
  const high = divRound(price * (million + band), million);
  const floor = 1n; // 0.0001
  return {
    min: fromScaled(low < floor ? floor : low),
    max: fromScaled(high),
  };
}

export function isWithinPriceBand(price, referencePrice, bandPercent) {
  const { min, max } = priceBandBounds(referencePrice, bandPercent);
  const value = toScaled(price);
  if (value === null || min === null || max === null) return false;
  return value >= toScaled(min) && value <= toScaled(max);
}

/**
 * (numerator / denominator) × 100 as a 2dp string; null when the denominator
 * is zero or either value is not a decimal.
 */
export function percentOf(numerator, denominator) {
  const top = toScaled(numerator);
  const bottom = toScaled(denominator);
  if (top === null || bottom === null || bottom === 0n) return null;
  return fromScaled(divRound(top * 1_000_000n, bottom), 2);
}

/** True when the string has at most `dp` decimal places (for input validation). */
export function hasAtMostDecimals(value, dp = 4) {
  return /^-?\d*\.?\d*$/.test(String(value)) && (String(value).split('.')[1] ?? '').length <= dp;
}
