import * as instruments from '../../repositories/instrument.repository.js';
import { getMarketStatus } from './marketClock.service.js';

/** Sector performance derived from the cached quote table only. */
export async function getSectors({ sort = 'avgChangePercent', order = 'desc' } = {}) {
  const rows = await instruments.sectorAggregates({ sort, order });
  const status = getMarketStatus();

  let newest = null;
  for (const row of rows) {
    if (row.as_of && (!newest || new Date(row.as_of) > newest)) newest = new Date(row.as_of);
  }

  return {
    data: rows.map((row) => ({
      sector: row.sector,
      instrumentCount: row.instrument_count,
      advancing: row.advancing,
      declining: row.declining,
      unchanged: row.unchanged,
      avgChangePercent: row.avg_change_percent,
    })),
    meta: {
      asOf: newest ? newest.toISOString() : null,
      marketState: status.state,
      sort,
      order,
      count: rows.length,
    },
  };
}
