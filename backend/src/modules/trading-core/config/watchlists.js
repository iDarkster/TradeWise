/**
 * Watchlist limits and naming defaults (Module 11).
 *
 * Watchlists are independent of holdings, orders and the wallet: they only ever
 * reference market instruments and never touch virtual money.
 */
export const MAX_WATCHLISTS_PER_USER = 10;
export const MAX_ITEMS_PER_WATCHLIST = 50;
export const DEFAULT_WATCHLIST_NAME = 'My Watchlist';

/** Advisory-lock namespace: one lock per user for watchlist-limit decisions. */
export const WATCHLIST_LOCK_NAMESPACE = 'watchlists:';
