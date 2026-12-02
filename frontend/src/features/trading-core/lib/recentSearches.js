const MAX_RECENTS = 6;
const PREFIX = 'tradewise:recent-searches';

export function recentSearchesKey(userId) {
  return `${PREFIX}:${userId ?? 'guest'}`;
}

/** Recent instrument searches, per user, capped at 6. Never sensitive data. */
export function readRecentSearches(userId) {
  try {
    const raw = window.localStorage.getItem(recentSearchesKey(userId));
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.slice(0, MAX_RECENTS) : [];
  } catch {
    return [];
  }
}

export function addRecentSearch(userId, item) {
  const entry = {
    symbol: item.symbol,
    exchange: item.exchange,
    name: item.name ?? item.symbol,
    instrumentType: item.instrumentType,
    path: item.path,
  };
  const existing = readRecentSearches(userId).filter((row) => row.path !== entry.path);
  const next = [entry, ...existing].slice(0, MAX_RECENTS);
  try {
    window.localStorage.setItem(recentSearchesKey(userId), JSON.stringify(next));
  } catch {
    // Storage disabled: recents simply do not persist.
  }
  return next;
}

export function clearRecentSearches(userId) {
  try {
    window.localStorage.removeItem(recentSearchesKey(userId));
  } catch {
    // Ignore.
  }
  return [];
}

export { MAX_RECENTS };
