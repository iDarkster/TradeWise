import { logger } from '../../config/logger.js';
import * as instruments from '../../repositories/instrument.repository.js';
import * as priceHistory from '../../repositories/priceHistory.repository.js';
import { AppError } from '../../utils/AppError.js';
import { getMarketDataProvider } from './providers/index.js';
import { persistDailyCandles } from './chart.service.js';

function toPoint(row) {
  return {
    t: row.trade_date,
    o: row.open,
    h: row.high,
    l: row.low,
    c: row.close,
    v: row.volume === null ? null : Number(row.volume),
  };
}

async function syncLastYear(instrument) {
  const provider = getMarketDataProvider();
  const chart = await provider.getChart(instrument.provider_symbol, {
    range: '1Y',
    interval: '1d',
  });
  await persistDailyCandles(instrument.id, chart, chart.source);
}

/**
 * Daily closes from price_history. When an instrument has no history at all it
 * is synced once (last year) before the requested range is read.
 */
export async function getDailyHistory(instrumentId, from, to) {
  const instrument = await instruments.findById(instrumentId);
  if (!instrument || !instrument.is_active) {
    throw AppError.notFound('Instrument not found', undefined, 'INSTRUMENT_NOT_FOUND');
  }

  let rows = await priceHistory.getRange(instrumentId, from, to);

  if (rows.length === 0) {
    const existing = await priceHistory.countForInstrument(instrumentId);
    if (existing === 0) {
      try {
        await syncLastYear(instrument);
      } catch (error) {
        logger.warn({ err: error, instrumentId }, 'On-demand history sync failed');
        throw new AppError('Market data is temporarily unavailable', {
          statusCode: 503,
          code: 'MARKET_DATA_UNAVAILABLE',
        });
      }
      rows = await priceHistory.getRange(instrumentId, from, to);
    }
  }

  return {
    instrumentId,
    symbol: instrument.symbol,
    exchange: instrument.exchange,
    currency: instrument.currency,
    from,
    to,
    points: rows.map(toPoint),
    source: rows[0]?.source ?? null,
  };
}

/** Map instrumentId -> last N daily closes (display-only numbers). */
export async function getSparklines(instrumentIds, days = 30) {
  const map = await priceHistory.sparklines(instrumentIds, days);
  return Object.fromEntries(map);
}
