import * as instruments from '../../repositories/instrument.repository.js';

export async function searchInstruments({ q, type, limit }) {
  const rows = await instruments.search({ query: q, type, limit });

  return rows.map((row) => ({
    instrumentId: row.id,
    symbol: row.symbol,
    exchange: row.exchange,
    name: row.name ?? row.symbol,
    instrumentType: row.instrument_type,
    sector: row.sector,
    logoUrl: row.logo_url ?? null,
    isTradable: row.is_tradable,
  }));
}
