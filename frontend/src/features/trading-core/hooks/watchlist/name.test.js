import { describe, expect, it } from 'vitest';
import { normalizeWatchlistName, validateWatchlistName } from './name.js';

describe('watchlist name helpers', () => {
  it('trims, collapses whitespace and strips control characters', () => {
    expect(normalizeWatchlistName('  Long   Term\tStocks  ')).toBe('Long Term Stocks');
    expect(normalizeWatchlistName('Clean\u0007Name')).toBe('Clean Name');
    expect(normalizeWatchlistName('Line\nBreak')).toBe('Line Break');
    expect(normalizeWatchlistName('   ')).toBe('');
  });

  it('validates required and maximum length', () => {
    expect(validateWatchlistName('   ')).toBe('Enter a watchlist name');
    expect(validateWatchlistName('a'.repeat(40))).toBeNull();
    expect(validateWatchlistName('a'.repeat(41))).toMatch(/40 characters or fewer/);
    expect(validateWatchlistName('📈 Movers')).toBeNull();
  });
});
