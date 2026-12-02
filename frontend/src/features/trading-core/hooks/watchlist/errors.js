import { MAX_ITEMS_PER_WATCHLIST, MAX_WATCHLISTS_PER_USER } from './limits.js';

/**
 * One place maps API codes to friendly text, used by toasts and inline errors.
 * Unknown failures fall back to the server message, then a generic sentence.
 */
const MESSAGES = {
  WATCHLIST_NAME_TAKEN: 'You already have a watchlist with that name.',
  WATCHLIST_LIMIT_REACHED: `You can have up to ${MAX_WATCHLISTS_PER_USER} watchlists.`,
  WATCHLIST_FULL: `This watchlist is full (${MAX_ITEMS_PER_WATCHLIST} stocks).`,
  DEFAULT_WATCHLIST_PROTECTED: 'Your default watchlist cannot be deleted.',
  INSTRUMENT_NOT_AVAILABLE: 'This stock is no longer available.',
  INSTRUMENT_NOT_FOUND: 'This stock could not be found.',
  WATCHLIST_NOT_FOUND: 'That watchlist no longer exists.',
  RATE_LIMITED: 'Too many requests. Wait a minute and try again.',
};

export function watchlistErrorMessage(error) {
  if (!error) return 'Something went wrong. Please try again.';
  return MESSAGES[error.code] ?? error.message ?? 'Something went wrong. Please try again.';
}
