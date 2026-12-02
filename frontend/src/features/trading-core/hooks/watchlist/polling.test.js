import { describe, expect, it } from 'vitest';
import { watchlistPollInterval } from './useWatchlistItems.js';

describe('watchlist polling', () => {
  it('polls every 30 s while the market is open and every 5 min otherwise', () => {
    expect(watchlistPollInterval('open')).toBe(30_000);
    expect(watchlistPollInterval('closed')).toBe(300_000);
    expect(watchlistPollInterval(undefined)).toBe(300_000);
  });
});
