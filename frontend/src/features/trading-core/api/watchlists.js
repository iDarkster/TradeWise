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

export function fetchWatchlists({ signal } = {}) {
  return api.getEnvelope('/api/watchlists', { signal });
}

export function fetchWatchlistItems(watchlistId, { sort, order } = {}, { signal } = {}) {
  return api.getEnvelope(
    withQuery(`/api/watchlists/${encodeURIComponent(watchlistId)}/items`, { sort, order }),
    { signal },
  );
}

/** `{ [instrumentId]: [watchlistId, ...] }` for the caller's lists. */
export function fetchWatchlistMembership(instrumentIds, { signal } = {}) {
  return api.get(
    withQuery('/api/watchlists/membership', {
      instrumentIds: Array.isArray(instrumentIds) ? instrumentIds.join(',') : instrumentIds,
    }),
    { signal },
  );
}

export function createWatchlist(name) {
  return api.post('/api/watchlists', { name });
}

export function renameWatchlist(watchlistId, name) {
  return api.patch(`/api/watchlists/${encodeURIComponent(watchlistId)}`, { name });
}

export function deleteWatchlist(watchlistId) {
  return api.delete(`/api/watchlists/${encodeURIComponent(watchlistId)}`);
}

export function addWatchlistItem(watchlistId, instrumentId) {
  return api.post(`/api/watchlists/${encodeURIComponent(watchlistId)}/items`, { instrumentId });
}

export function removeWatchlistItem(watchlistId, instrumentId) {
  return api.delete(
    `/api/watchlists/${encodeURIComponent(watchlistId)}/items/${encodeURIComponent(instrumentId)}`,
  );
}
