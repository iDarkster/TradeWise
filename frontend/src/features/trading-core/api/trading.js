import { api } from '../lib/apiClient.js';
import { withQuery } from '../lib/withQuery.js';

/** Trading API surface (orders, portfolio, public config). */

export function fetchTradingConfig({ signal } = {}) {
  return api.get('/api/trading/config', { signal });
}

export function fetchOrderPreview(body, { signal } = {}) {
  return api.post('/api/orders/preview', body, { signal });
}

export function placeOrder(body) {
  return api.post('/api/orders', body);
}

export function cancelOrder(id) {
  return api.post(`/api/orders/${encodeURIComponent(id)}/cancel`);
}

function statusParam(status) {
  if (Array.isArray(status)) return status.join(',');
  return status;
}

/** Returns `{ data, meta: { page, pageSize, total } }`. */
export function fetchOrders(params = {}, { signal } = {}) {
  return api.getEnvelope(
    withQuery('/api/orders', {
      status: statusParam(params.status),
      side: params.side,
      instrumentId: params.instrumentId,
      from: params.from,
      to: params.to,
      page: params.page,
      pageSize: params.pageSize,
    }),
    { signal },
  );
}

export function fetchOrder(id, { signal } = {}) {
  return api.get(`/api/orders/${encodeURIComponent(id)}`, { signal });
}

/** Returns `{ data, meta }` where meta carries the valuation freshness flags. */
export function fetchHoldings(params = {}, { signal } = {}) {
  return api.getEnvelope(
    withQuery('/api/portfolio/holdings', { sort: params.sort, order: params.order }),
    { signal },
  );
}

export function fetchHoldingForInstrument(instrumentId, { signal } = {}) {
  return api.get(`/api/portfolio/holdings/by-instrument/${encodeURIComponent(instrumentId)}`, {
    signal,
  });
}

export function fetchPortfolioSummary({ signal } = {}) {
  return api.get('/api/portfolio/summary', { signal });
}

export function fetchPortfolioAnalysis({ signal } = {}) {
  return api.get('/api/portfolio/analysis', { signal });
}

export function fetchPortfolioAllocation({ signal } = {}) {
  return api.get('/api/portfolio/allocation', { signal });
}

/** Positions list. Returns `{ data, meta: { page, pageSize, total } }`. */
export function fetchPositions(params = {}, { signal } = {}) {
  return api.getEnvelope(
    withQuery('/api/positions', {
      status: params.status,
      instrumentId: params.instrumentId,
      from: params.from,
      to: params.to,
      sort: params.sort,
      order: params.order,
      page: params.page,
      pageSize: params.pageSize,
    }),
    { signal },
  );
}

export function fetchPosition(id, { signal } = {}) {
  return api.get(`/api/positions/${encodeURIComponent(id)}`, { signal });
}

export function fetchPositionsSummary({ signal } = {}) {
  return api.get('/api/positions/summary', { signal });
}

/** Executed trades. Returns `{ data, meta: { page, pageSize, total } }`. */
export function fetchTrades(params = {}, { signal } = {}) {
  return api.getEnvelope(
    withQuery('/api/trades', {
      side: params.side,
      instrumentId: params.instrumentId,
      from: params.from,
      to: params.to,
      page: params.page,
      pageSize: params.pageSize,
    }),
    { signal },
  );
}

/** CSV download; resolves `{ blob, filename, truncated }`. */
export function fetchTradesExport(params = {}, { signal } = {}) {
  return api.getBlob(
    withQuery('/api/trades/export', {
      side: params.side,
      instrumentId: params.instrumentId,
      from: params.from,
      to: params.to,
    }),
    { signal },
  );
}
