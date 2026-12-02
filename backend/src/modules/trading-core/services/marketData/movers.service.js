import { env } from '../../config/tradingConfig.js';
import * as quotes from '../../repositories/quote.repository.js';
import { getSparklines } from './history.service.js';
import { getMarketStatus } from './marketClock.service.js';

export async function getMovers({ type, limit, sparkline = false }) {
  const rows = await quotes.movers({ type, limit });
  const now = new Date();
  const status = getMarketStatus({ now });

  const sparklines = sparkline
    ? await getSparklines(
        rows.map((row) => row.instrument_id),
        30,
      )
    : null;

  const data = rows.map((row) => {
    const item = {
      instrumentId: row.instrument_id,
      symbol: row.symbol,
      exchange: row.exchange,
      name: row.name ?? row.symbol,
      currency: row.currency,
      logoUrl: row.logo_url ?? null,
      price: row.price,
      change: row.change,
      changePercent: row.change_percent,
      volume: row.volume === null ? null : Number(row.volume),
      marketState: row.market_state,
      asOf: new Date(row.provider_time).toISOString(),
    };
    if (sparklines) item.sparkline = sparklines[row.instrument_id] ?? [];
    return item;
  });

  const newest = rows.reduce((latest, row) => {
    const time = new Date(row.provider_time).getTime();
    return time > latest ? time : latest;
  }, 0);

  const newestAge = newest ? Math.floor((now.getTime() - newest) / 1000) : null;

  return {
    data,
    meta: {
      type,
      asOf: newest ? new Date(newest).toISOString() : null,
      marketState: status.state,
      isStale: status.isOpen && newestAge !== null && newestAge > env.QUOTE_STALE_AFTER_SECONDS,
      count: data.length,
    },
  };
}
