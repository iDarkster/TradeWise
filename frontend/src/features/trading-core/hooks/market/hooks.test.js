import { describe, expect, it } from 'vitest';
import { POLL_INTERVAL_CLOSED_MS, POLL_INTERVAL_OPEN_MS, pollIntervalFor } from './polling.js';
import { CHART_RANGES, MARKET_DATA_NOTICE } from '../../config/market.js';

describe('market polling', () => {
  it('polls fast only while the market is open', () => {
    expect(pollIntervalFor('open')).toBe(POLL_INTERVAL_OPEN_MS);
    expect(pollIntervalFor('closed')).toBe(POLL_INTERVAL_CLOSED_MS);
    expect(pollIntervalFor('pre')).toBe(POLL_INTERVAL_CLOSED_MS);
    expect(POLL_INTERVAL_OPEN_MS).toBeLessThan(POLL_INTERVAL_CLOSED_MS);
  });
});

describe('market display config', () => {
  it('exposes nine ranges and the delayed-data notice', () => {
    expect(CHART_RANGES.map((r) => r.id)).toEqual(['1D', '1W', '1M', '3M', '6M', '1Y', '3Y', '5Y', 'ALL']);
    expect(MARKET_DATA_NOTICE).toMatch(/unofficial third-party provider/i);
  });
});
