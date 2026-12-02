export const POLL_INTERVAL_OPEN_MS = 30_000;
export const POLL_INTERVAL_CLOSED_MS = 5 * 60_000;

/** Fast polling only while the exchange is open. */
export function pollIntervalFor(marketState) {
  return marketState === 'open' ? POLL_INTERVAL_OPEN_MS : POLL_INTERVAL_CLOSED_MS;
}

/** React Query refetchInterval that reads the market state from cached data. */
export function makeRefetchInterval(getMarketState) {
  return (query) => pollIntervalFor(getMarketState(query.state.data));
}
