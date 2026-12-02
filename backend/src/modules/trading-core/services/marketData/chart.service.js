import { env } from '../../config/tradingConfig.js';
import { logger } from '../../config/logger.js';
import * as cache from '../../repositories/chartCache.repository.js';
import * as instruments from '../../repositories/instrument.repository.js';
import * as priceHistory from '../../repositories/priceHistory.repository.js';
import { AppError } from '../../utils/AppError.js';
import { toDecimal, toMoneyString } from '../../utils/money.js';
import { getMarketDataProvider } from './providers/index.js';
import { getMarketStatus } from './marketClock.service.js';

export const CHART_RANGES = ['1D', '1W', '1M', '3M', '6M', '1Y', '3Y', '5Y', 'ALL'];

const INTERVALS = {
  '1D': '5m',
  '1W': '30m',
  '1M': '1d',
  '3M': '1d',
  '6M': '1d',
  '1Y': '1d',
  '3Y': '1wk',
  '5Y': '1wk',
  ALL: '1mo',
};

/** Intraday ranges are anchored to whole trading sessions. */
const INTRADAY_SESSIONS = { '1D': 1, '1W': 5 };

const IST_DAY_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: env.MARKET_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const inFlight = new Map();

export function intervalForRange(range) {
  return INTERVALS[range] ?? INTERVALS['1Y'];
}

/** YYYY-MM-DD of an instant in the exchange timezone (Asia/Kolkata). */
export function istDateKey(date) {
  return IST_DAY_FORMATTER.format(date);
}

function cacheSeconds(range, status) {
  if (range === '1D' || range === '1W') {
    return status.isOpen ? env.CHART_CACHE_SECONDS_INTRADAY : env.CHART_CACHE_SECONDS_DAILY;
  }
  return env.CHART_CACHE_SECONDS_DAILY;
}

/**
 * Keeps only the latest N trading sessions for intraday ranges. The provider
 * is asked for a window of calendar days, so on a weekend the most recent
 * session is Friday rather than an empty series.
 */
export function selectSessions(points, sessions) {
  const byDate = new Map();
  for (const point of points) {
    const date = istDateKey(point.t);
    const list = byDate.get(date) ?? [];
    list.push(point);
    byDate.set(date, list);
  }

  const dates = [...byDate.keys()].sort().slice(-sessions);
  const selected = dates.flatMap((date) => byDate.get(date));
  selected.sort((a, b) => a.t.getTime() - b.t.getTime());

  return {
    points: selected,
    sessionDate: dates.at(-1) ?? null,
  };
}

/** Applies the range's session window and derives display metadata. */
export function shapeChart(chart, range) {
  const sessions = INTRADAY_SESSIONS[range];

  if (!sessions) {
    const points = [...chart.points].sort((a, b) => a.t.getTime() - b.t.getTime());
    return {
      points,
      sessionDate: points.length > 0 ? istDateKey(points.at(-1).t) : null,
      asOf: chart.asOf,
      previousClose: chart.previousClose,
    };
  }

  const selected = selectSessions(chart.points, sessions);
  const lastPoint = selected.points.at(-1);
  return {
    points: selected.points,
    sessionDate: selected.sessionDate,
    // The close of the last candle is the truthful "as of" for a session view.
    asOf: lastPoint?.t ?? chart.asOf,
    previousClose: chart.previousClose,
  };
}

function toPayload(chart, range, interval, sessionDate) {
  return {
    previousClose: chart.previousClose,
    points: chart.points.map((point) => ({
      t: point.t.toISOString(),
      o: point.o,
      h: point.h,
      l: point.l,
      c: point.c,
      v: point.v,
    })),
    asOf: chart.asOf.toISOString(),
    sessionDate,
    range,
    interval,
    source: chart.source,
  };
}

/** Upserts a daily chart into permanent price_history rows. */
export async function persistDailyCandles(instrumentId, chart, source) {
  const candles = chart.points.map((point) => ({
    date: point.t.toISOString().slice(0, 10),
    open: point.o,
    high: point.h,
    low: point.l,
    close: point.c,
    volume: point.v,
  }));
  return priceHistory.upsertDaily(instrumentId, candles, source);
}

/**
 * Range summary derived with decimal.js: 1D starts at the previous close, every
 * other range starts at the first point's close. Divide-by-zero yields a null
 * percentage rather than Infinity.
 */
export function buildSummary(points, range, previousClose) {
  if (!Array.isArray(points) || points.length === 0) return null;

  const startRaw = range === '1D' ? previousClose : points[0].c;
  const endRaw = points.at(-1).c;
  if (startRaw === null || startRaw === undefined || startRaw === '') return null;
  if (endRaw === null || endRaw === undefined || endRaw === '') return null;

  const start = toDecimal(startRaw);
  const end = toDecimal(endRaw);
  const change = end.minus(start);
  const percent = start.isZero() ? null : change.div(start).times(100);

  return {
    startPrice: toMoneyString(start),
    endPrice: toMoneyString(end),
    change: toMoneyString(change),
    changePercent: percent === null ? null : toMoneyString(percent, 4),
  };
}

function unavailable() {
  return new AppError('Market data is temporarily unavailable', {
    statusCode: 503,
    code: 'MARKET_DATA_UNAVAILABLE',
  });
}

/**
 * For 1D the dashed baseline must be the previous trading day's close. History
 * is authoritative (it is keyed by trading date); the provider's meta close is
 * only a fallback for instruments without history.
 */
async function resolvePreviousClose(instrumentId, range, sessionDate, providerPreviousClose) {
  if (range !== '1D' || !sessionDate) return providerPreviousClose;

  const previous = await priceHistory.closeBefore(instrumentId, sessionDate);
  return previous ?? providerPreviousClose;
}

async function fetchChart(instrument, range, status) {
  const interval = intervalForRange(range);
  const provider = getMarketDataProvider();
  const raw = await provider.getChart(instrument.provider_symbol, { range, interval });

  const shaped = shapeChart(raw, range);
  if (shaped.points.length === 0) {
    // Never persist an empty series: the caller falls back to stale cache or 503.
    logger.warn(
      { instrumentId: instrument.id, range, interval },
      'Market data provider returned an empty chart series',
    );
    throw unavailable();
  }

  const chart = {
    points: shaped.points,
    asOf: shaped.asOf,
    source: raw.source,
    previousClose: await resolvePreviousClose(
      instrument.id,
      range,
      shaped.sessionDate,
      raw.previousClose,
    ),
  };

  const fetchedAt = new Date();
  const expiresAt = new Date(fetchedAt.getTime() + cacheSeconds(range, status) * 1000);
  const payload = toPayload(chart, range, interval, shaped.sessionDate);

  await cache.upsert({
    instrumentId: instrument.id,
    range,
    interval,
    payload,
    fetchedAt,
    expiresAt,
  });

  if (interval === '1d') {
    await persistDailyCandles(instrument.id, chart, chart.source);
  }

  return {
    instrumentId: instrument.id,
    range,
    interval,
    previousClose: payload.previousClose,
    points: payload.points,
    summary: buildSummary(payload.points, range, payload.previousClose),
    asOf: payload.asOf,
    sessionDate: payload.sessionDate,
    fetchedAt: fetchedAt.toISOString(),
    isStale: false,
    source: payload.source,
  };
}

function fromCache(instrumentId, range, cached, isStale) {
  const payload = cached.payload;
  return {
    instrumentId,
    range,
    interval: cached.interval,
    previousClose: payload.previousClose,
    points: payload.points,
    summary: buildSummary(payload.points, range, payload.previousClose),
    asOf: payload.asOf,
    sessionDate: payload.sessionDate ?? null,
    fetchedAt: new Date(cached.fetched_at).toISOString(),
    isStale,
    source: payload.source,
  };
}

/**
 * Chart with a DB cache. Expired cache is served with isStale=true when the
 * provider fails (or returns nothing usable); with no cache at all the request
 * fails with 503.
 */
export async function getChart(instrumentId, range = '1Y', { now = new Date() } = {}) {
  const instrument = await instruments.findById(instrumentId);
  if (!instrument || !instrument.is_active) {
    throw AppError.notFound('Instrument not found', undefined, 'INSTRUMENT_NOT_FOUND');
  }

  const status = getMarketStatus({ now });
  const cached = await cache.get(instrumentId, range);
  const nowMs = now.getTime();
  const cachedUsable =
    cached && Array.isArray(cached.payload?.points) && cached.payload.points.length > 0;

  if (cachedUsable && new Date(cached.expires_at).getTime() > nowMs) {
    return fromCache(instrumentId, range, cached, false);
  }

  const key = `${instrumentId}:${range}`;
  if (!inFlight.has(key)) {
    const promise = fetchChart(instrument, range, status);
    inFlight.set(key, promise);
    const cleanup = () => inFlight.delete(key);
    promise.then(cleanup, cleanup);
  }

  try {
    return await inFlight.get(key);
  } catch (error) {
    logger.warn({ err: error, instrumentId, range }, 'Chart fetch failed; checking expired cache');

    if (cachedUsable) return fromCache(instrumentId, range, cached, true);
    throw unavailable();
  }
}

/** Test helper. */
export function resetChartState() {
  inFlight.clear();
}
