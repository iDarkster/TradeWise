import { api } from '../lib/apiClient.js';

function withQuery(path, params = {}) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    query.set(key, String(value));
  }
  const text = query.toString();
  return text ? `${path}?${text}` : path;
}

export function fetchMarketStatus({ signal } = {}) {
  return api.get('/api/market/status', { signal });
}

export function fetchIndices({ signal } = {}) {
  return api.get('/api/market/indices', { signal });
}

export function fetchSearch({ q, type, limit }, { signal } = {}) {
  return api.get(withQuery('/api/market/search', { q, type, limit }), { signal });
}

export function fetchMovers({ type = 'gainers', limit = 10, sparkline }, { signal } = {}) {
  return api.get(
    withQuery('/api/market/movers', {
      type,
      limit,
      sparkline: sparkline ? 'true' : undefined,
    }),
    { signal },
  );
}

export function fetchInstrumentBySymbol({ exchange, symbol }, { signal } = {}) {
  return api.get(
    `/api/market/instruments/by-symbol/${encodeURIComponent(exchange)}/${encodeURIComponent(symbol)}`,
    { signal },
  );
}

export function fetchQuotes({ ids, sparkline }, { signal } = {}) {
  return api.get(
    withQuery('/api/market/quotes', {
      ids: Array.isArray(ids) ? ids.join(',') : ids,
      sparkline: sparkline ? 'true' : undefined,
    }),
    { signal },
  );
}

/** Quotes envelope; `meta.sparklines` is keyed by instrument id when requested. */
export function fetchQuotesEnvelope({ ids, sparkline }, { signal } = {}) {
  return api.getEnvelope(
    withQuery('/api/market/quotes', {
      ids: Array.isArray(ids) ? ids.join(',') : ids,
      sparkline: sparkline ? 'true' : undefined,
    }),
    { signal },
  );
}

export function fetchSectors({ sort, order } = {}, { signal } = {}) {
  return api.get(withQuery('/api/market/sectors', { sort, order }), { signal });
}

export function fetchStocks(
  { q, sector, sort, order, page, pageSize = 20, sparkline } = {},
  { signal } = {},
) {
  return api.getEnvelope(
    withQuery('/api/market/stocks', {
      q,
      sector,
      sort,
      order,
      page,
      pageSize,
      sparkline: sparkline ? 'true' : undefined,
    }),
    { signal },
  );
}

export function fetchIndexBySymbol(symbol, { signal } = {}) {
  return api.get(`/api/market/indices/${encodeURIComponent(symbol)}`, { signal });
}

export function fetchChart(instrumentId, range, { signal } = {}) {
  return api.get(
    withQuery(`/api/market/instruments/${encodeURIComponent(instrumentId)}/chart`, { range }),
    { signal },
  );
}
