import { logger } from '../../config/logger.js';
import { toDecimal, toMoneyString } from '../../utils/money.js';

const MARKET_STATE_MAP = {
  REGULAR: 'open',
  CLOSED: 'closed',
  PRE: 'pre',
  PREPRE: 'pre',
  POST: 'post',
  POSTPOST: 'post',
};

export function mapMarketState(raw) {
  if (!raw) return 'unknown';
  return MARKET_STATE_MAP[String(raw).toUpperCase()] ?? 'unknown';
}

function toFiniteNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  const number = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(number) ? number : null;
}

function optionalMoney(value) {
  const number = toFiniteNumber(value);
  return number === null ? null : toMoneyString(number);
}

function toVolume(value) {
  const number = toFiniteNumber(value);
  return number === null ? null : Math.trunc(number);
}

function toDate(value, fallback = new Date()) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value;
  if (value === undefined || value === null) return fallback;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? fallback : date;
}

/**
 * Normalizes one raw Yahoo-style quote. Returns null for unusable prices so a
 * broken provider payload can never overwrite a good cached quote.
 */
export function normalizeQuote(raw, { source, fetchedAt = new Date() } = {}) {
  if (!raw || typeof raw !== 'object') return null;

  const price = toFiniteNumber(raw.regularMarketPrice);
  if (price === null || price <= 0) return null;
  if (!raw.symbol) return null;

  const previousCloseNumber = toFiniteNumber(raw.regularMarketPreviousClose);
  const previousClose =
    previousCloseNumber !== null && previousCloseNumber > 0 ? previousCloseNumber : null;

  let change = null;
  let changePercent = null;
  if (previousClose !== null) {
    const priceDecimal = toDecimal(price);
    const previousDecimal = toDecimal(previousClose);
    const delta = priceDecimal.minus(previousDecimal);
    change = toMoneyString(delta);
    changePercent = toMoneyString(delta.div(previousDecimal).times(100), 4);
  }

  return {
    providerSymbol: String(raw.symbol),
    price: toMoneyString(price),
    previousClose: previousClose === null ? null : toMoneyString(previousClose),
    open: optionalMoney(raw.regularMarketOpen),
    high: optionalMoney(raw.regularMarketDayHigh),
    low: optionalMoney(raw.regularMarketDayLow),
    change,
    changePercent,
    volume: toVolume(raw.regularMarketVolume),
    marketState: mapMarketState(raw.marketState),
    providerTime: toDate(raw.regularMarketTime, fetchedAt),
    fetchedAt,
    source: source ?? 'unknown',
  };
}

/** Normalizes many raw quotes, logging and dropping invalid ones. */
export function normalizeQuotes(rawQuotes, { source, fetchedAt = new Date() } = {}) {
  const quotes = [];
  let rejected = 0;

  for (const raw of Array.isArray(rawQuotes) ? rawQuotes : []) {
    const quote = normalizeQuote(raw, { source, fetchedAt });
    if (quote) quotes.push(quote);
    else {
      rejected += 1;
      logger.warn(
        { symbol: raw?.symbol ?? null, source },
        'Discarded market quote with missing or invalid price',
      );
    }
  }

  return { quotes, rejected };
}

/**
 * Normalizes an intraday/daily chart. Points with a missing close are dropped;
 * chart series are display-only, so they may stay as plain JS numbers.
 */
export function normalizeChart(payload, { source, fetchedAt = new Date() } = {}) {
  const rawMeta = payload?.meta ?? {};
  const rawQuotes = Array.isArray(payload?.quotes) ? payload.quotes : [];

  const points = [];
  for (const point of rawQuotes) {
    const close = toFiniteNumber(point?.close);
    const date = point?.date ? new Date(point.date) : null;
    if (close === null || !date || Number.isNaN(date.getTime())) continue;
    points.push({
      t: date,
      o: toFiniteNumber(point.open) ?? close,
      h: toFiniteNumber(point.high) ?? close,
      l: toFiniteNumber(point.low) ?? close,
      c: close,
      v: toVolume(point.volume),
    });
  }

  const previousClose = optionalMoney(rawMeta.chartPreviousClose ?? rawMeta.previousClose);
  const asOf = toDate(rawMeta.regularMarketTime ?? points.at(-1)?.t ?? fetchedAt, fetchedAt);

  return { previousClose, points, asOf, source: source ?? 'unknown' };
}

/** Extracts only the profile fields the provider actually returned. */
export function normalizeProfile(profile, quote) {
  const brief = profile ?? {};
  const name = quote?.longName ?? quote?.shortName ?? null;

  const pickString = (value) =>
    typeof value === 'string' && value.trim() !== '' ? value.trim() : null;

  return {
    name: pickString(name),
    sector: pickString(brief.sector),
    industry: pickString(brief.industry),
    description: pickString(brief.longBusinessSummary) ?? pickString(brief.description),
    website: pickString(brief.website),
  };
}
