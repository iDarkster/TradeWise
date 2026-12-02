import { env } from '../../config/tradingConfig.js';
import * as instruments from '../../repositories/instrument.repository.js';
import { getSparklines } from './history.service.js';
import { getMarketStatus } from './marketClock.service.js';

function ageSeconds(fetchedAt, now) {
  const value = new Date(fetchedAt).getTime();
  if (Number.isNaN(value)) return Number.MAX_SAFE_INTEGER;
  return Math.max(0, Math.floor((now.getTime() - value) / 1000));
}

/**
 * Paginated screener. Reads only cached market_quotes — a page of results never
 * triggers per-row provider calls. isStale follows the quote service's age rule
 * (only meaningful while the market is open) without refreshing anything.
 */
export async function getStockList({
  q = null,
  sector = null,
  sort = 'symbol',
  order = 'asc',
  page = 1,
  pageSize = 20,
  sparkline = false,
} = {}) {
  const { rows, total, asOf } = await instruments.listStocks({
    q: q || null,
    sector: sector || null,
    sort,
    order,
    limit: pageSize,
    offset: (page - 1) * pageSize,
  });

  const now = new Date();
  const status = getMarketStatus({ now });

  const sparklines = sparkline
    ? await getSparklines(
        rows.map((row) => row.id),
        30,
      )
    : null;

  const data = rows.map((row) => {
    const item = {
      instrumentId: row.id,
      symbol: row.symbol,
      exchange: row.exchange,
      name: row.name ?? row.symbol,
      sector: row.sector,
      instrumentType: row.instrument_type,
      logoUrl: row.logo_url ?? null,
      price: row.price,
      previousClose: row.previous_close,
      change: row.change,
      changePercent: row.change_percent,
      volume: row.volume === null ? null : Number(row.volume),
      asOf: new Date(row.provider_time).toISOString(),
      marketState: row.market_state,
      isStale: status.isOpen && ageSeconds(row.fetched_at, now) > env.QUOTE_STALE_AFTER_SECONDS,
    };
    if (sparklines) item.sparkline = sparklines[row.id] ?? [];
    return item;
  });

  return {
    data,
    meta: {
      page,
      pageSize,
      total,
      asOf: asOf ? new Date(asOf).toISOString() : null,
      marketState: status.state,
      sort,
      order,
    },
  };
}
