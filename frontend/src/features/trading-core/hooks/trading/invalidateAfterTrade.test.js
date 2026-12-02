import { describe, expect, it, vi } from 'vitest';
import { invalidateAfterTrade } from './invalidateAfterTrade.js';

describe('invalidateAfterTrade', () => {
  it('invalidates only the in-scope trading-core queries', () => {
    const queryClient = { invalidateQueries: vi.fn() };

    invalidateAfterTrade(queryClient);

    const keys = queryClient.invalidateQueries.mock.calls.map(([arg]) => arg.queryKey);
    expect(keys).toEqual([
      ['wallet'],
      ['portfolio'],
      ['orders'],
      ['positions'],
      ['trades'],
      ['trading'],
    ]);
  });
});
