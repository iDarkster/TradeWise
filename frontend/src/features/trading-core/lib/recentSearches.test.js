import { beforeEach, describe, expect, it } from 'vitest';
import {
  MAX_RECENTS,
  addRecentSearch,
  clearRecentSearches,
  readRecentSearches,
} from './recentSearches.js';

const USER = 'user-1';

function item(index) {
  return {
    symbol: `SYM${index}`,
    exchange: 'NSE',
    name: `Symbol ${index}`,
    instrumentType: 'equity',
    path: `/stocks/NSE/SYM${index}`,
  };
}

beforeEach(() => {
  window.localStorage.clear();
});

describe('recent searches', () => {
  it('stores newest first and caps the list', () => {
    for (let index = 0; index < MAX_RECENTS + 2; index += 1) {
      addRecentSearch(USER, item(index));
    }

    const stored = readRecentSearches(USER);
    expect(stored).toHaveLength(MAX_RECENTS);
    expect(stored[0].symbol).toBe(`SYM${MAX_RECENTS + 1}`);
    expect(stored.map((row) => row.path)).not.toContain('/stocks/NSE/SYM0');
  });

  it('moves a repeated search to the front without duplicating it', () => {
    addRecentSearch(USER, item(1));
    addRecentSearch(USER, item(2));
    addRecentSearch(USER, item(1));

    const stored = readRecentSearches(USER);
    expect(stored.map((row) => row.symbol)).toEqual(['SYM1', 'SYM2']);
  });

  it('is per user and clearable', () => {
    addRecentSearch(USER, item(1));
    expect(readRecentSearches('other-user')).toEqual([]);

    clearRecentSearches(USER);
    expect(readRecentSearches(USER)).toEqual([]);
  });
});
