import { env } from '../../config/tradingConfig.js';
import { logger } from '../../config/logger.js';
import * as quotes from '../../repositories/quote.repository.js';
import * as instruments from '../../repositories/instrument.repository.js';
import { AppError } from '../../utils/AppError.js';
import { getMarketDataProvider } from './providers/index.js';
import { getMarketStatus } from './marketClock.service.js';

/** Per-symbol in-flight refresh promises (single-flight). */
const inFlight = new Map();

function ageSeconds(date, now) {
  if (!date) return Number.MAX_SAFE_INTEGER;
  const value = new Date(date).getTime();
  if (Number.isNaN(value)) return Number.MAX_SAFE_INTEGER;
  return Math.max(0, Math.floor((now.getTime() - value) / 1000));
}

function freshWindow(status) {
  return status.isOpen ? env.QUOTE_FRESH_SECONDS_OPEN : env.QUOTE_FRESH_SECONDS_CLOSED;
}

/**
 * Starts one batched provider call and exposes each symbol through the
 * single-flight map, so concurrent requests for the same symbol join it.
 */
function startBatch(providerSymbols) {
  const provider = getMarketDataProvider();
  const batch = provider.getQuotes(providerSymbols).then((list) => {
    const bySymbol = new Map();
    for (const quote of list) bySymbol.set(quote.providerSymbol, quote);
    return bySymbol;
  });

  for (const symbol of providerSymbols) {
    const symbolPromise = batch.then((map) => map.get(symbol) ?? null);
    inFlight.set(symbol, symbolPromise);

    // Keep a fulfilled promise briefly so requests that were already waiting
    // on the database join the same provider call instead of starting another.
    const cleanup = () => {
      if (inFlight.get(symbol) === symbolPromise) inFlight.delete(symbol);
    };
    symbolPromise.then(() => {
      const timer = setTimeout(cleanup, 1000);
      timer.unref?.();
    }, cleanup);
  }

  return batch;
}

/** Refreshes the given instruments from the provider and upserts valid quotes. */
export async function refreshInstruments(instrumentRows) {
  const symbols = [...new Set(instrumentRows.map((row) => row.provider_symbol))];
  if (symbols.length === 0) return { ok: 0, failed: 0, rejected: 0 };

  const missing = symbols.filter((symbol) => !inFlight.has(symbol));
  if (missing.length > 0) startBatch(missing);

  const results = await Promise.allSettled(
    symbols.map((symbol) => inFlight.get(symbol) ?? Promise.resolve(null)),
  );

  const byInstrument = new Map(instrumentRows.map((row) => [row.provider_symbol, row]));
  const rows = [];
  let failed = 0;

  for (const result of results) {
    if (result.status !== 'fulfilled') {
      failed += 1;
      continue;
    }
    const quote = result.value;
    if (!quote) {
      failed += 1;
      continue;
    }
    const instrument = byInstrument.get(quote.providerSymbol);
    if (!instrument) continue;

    rows.push({
      instrumentId: instrument.id,
      price: quote.price,
      previousClose: quote.previousClose,
      open: quote.open,
      high: quote.high,
      low: quote.low,
      change: quote.change,
      changePercent: quote.changePercent,
      volume: quote.volume,
      marketState: quote.marketState,
      providerTime: quote.providerTime,
      source: quote.source,
    });
  }

  const written = await quotes.upsertMany(rows);
  return { ok: written, failed, rejected: failed };
}

function buildQuoteResponse(instrument, row, { status, now, refreshFailed }) {
  if (!row) return null;

  const age = ageSeconds(row.fetched_at, now);
  const window = freshWindow(status);
  const staleByAge = status.isOpen && age > env.QUOTE_STALE_AFTER_SECONDS;
  const staleByFailure = refreshFailed && age > window;
  const isStale = staleByAge || staleByFailure;

  const response = {
    instrumentId: instrument.id,
    symbol: instrument.symbol,
    exchange: instrument.exchange,
    name: instrument.name ?? instrument.symbol,
    price: row.price,
    previousClose: row.previous_close,
    open: row.open,
    high: row.high,
    low: row.low,
    change: row.change,
    changePercent: row.change_percent,
    volume: row.volume === null ? null : Number(row.volume),
    currency: instrument.currency,
    marketState: row.market_state,
    asOf: new Date(row.provider_time).toISOString(),
    fetchedAt: new Date(row.fetched_at).toISOString(),
    ageSeconds: age,
    isStale,
    source: row.source,
  };

  if (refreshFailed) response.staleReason = 'PROVIDER_UNAVAILABLE';
  return response;
}

async function loadActiveInstruments(instrumentIds) {
  const unique = [...new Set(instrumentIds)];
  const rows = await instruments.findByIds(unique);
  const byId = new Map(rows.filter((row) => row.is_active).map((row) => [row.id, row]));
  return unique.map((id) => byId.get(id)).filter(Boolean);
}

/**
 * Returns quotes with stale-while-revalidate semantics. Missing rows are only
 * refreshed when their cache is absent or older than the freshness window.
 * On provider failure cached quotes are served with isStale/staleReason.
 */
export async function getQuotes(instrumentIds, { now = new Date() } = {}) {
  if (!Array.isArray(instrumentIds) || instrumentIds.length === 0) return [];

  const instrumentRows = await loadActiveInstruments(instrumentIds);
  if (instrumentRows.length === 0) {
    throw AppError.notFound('Instrument not found', undefined, 'INSTRUMENT_NOT_FOUND');
  }

  const status = getMarketStatus({ now });
  const window = freshWindow(status);

  let cached = await quotes.findByInstrumentIds(instrumentRows.map((row) => row.id));
  const cachedById = new Map(cached.map((row) => [row.instrument_id, row]));

  const needsRefresh = instrumentRows.filter((instrument) => {
    const row = cachedById.get(instrument.id);
    return !row || ageSeconds(row.fetched_at, now) > window;
  });

  let refreshFailed = false;
  if (needsRefresh.length > 0) {
    const outcome = await refreshInstruments(needsRefresh);
    refreshFailed = outcome.failed > 0;
    if (refreshFailed) {
      logger.warn(
        { instrumentCount: needsRefresh.length, failed: outcome.failed },
        'Quote refresh failed; serving cached data',
      );
    }
    cached = await quotes.findByInstrumentIds(instrumentRows.map((row) => row.id));
    cachedById.clear();
    for (const row of cached) cachedById.set(row.instrument_id, row);
  }

  const order = new Map(instrumentIds.map((id, index) => [id, index]));
  const ordered = [...instrumentRows].sort(
    (a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0),
  );

  return ordered
    .map((instrument) =>
      buildQuoteResponse(instrument, cachedById.get(instrument.id), {
        status,
        now,
        refreshFailed,
      }),
    )
    .filter(Boolean);
}

/** Single instrument quote; 503 when there is no cache and the provider fails. */
export async function getQuote(instrumentId, options = {}) {
  const [quote] = await getQuotes([instrumentId], options);
  if (!quote) {
    throw new AppError('Market data is temporarily unavailable', {
      statusCode: 503,
      code: 'MARKET_DATA_UNAVAILABLE',
    });
  }
  return quote;
}

/**
 * Facts for the future trading engine. Does not decide whether trading is
 * allowed — it only refuses inactive/non-tradable instruments.
 */
export async function getTradablePrice(instrumentId, options = {}) {
  const instrument = await instruments.findById(instrumentId);
  if (!instrument || !instrument.is_active || !instrument.is_tradable) {
    throw AppError.notFound('Instrument not found', undefined, 'INSTRUMENT_NOT_FOUND');
  }

  const quote = await getQuote(instrumentId, options);
  return {
    instrumentId: quote.instrumentId,
    price: quote.price,
    asOf: quote.asOf,
    marketState: quote.marketState,
    isStale: quote.isStale,
    ageSeconds: quote.ageSeconds,
  };
}

/** Test helper: clears in-flight state between cases. */
export function resetQuoteState() {
  inFlight.clear();
}
