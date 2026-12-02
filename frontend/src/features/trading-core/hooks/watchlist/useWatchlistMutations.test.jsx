import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { fail, installApi, ok } from '../../test/apiMock.js';
import { watchlistKeys } from './keys.js';
import { useAddToWatchlist, useRemoveFromWatchlist } from './useWatchlistMutations.js';

const LISTS = {
  data: [
    { id: 'w1', name: 'My Watchlist', isDefault: true, itemCount: 2 },
    { id: 'w2', name: 'Ideas', isDefault: false, itemCount: 0 },
  ],
  meta: { maxWatchlists: 10, maxItemsPerWatchlist: 50 },
};

function setup(queryClient) {
  const wrapper = ({ children }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return wrapper;
}

describe('watchlist mutations', () => {
  let queryClient;

  beforeEach(() => {
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: 60_000, refetchInterval: false } },
    });
    queryClient.setQueryData(watchlistKeys.lists(), LISTS);
    queryClient.setQueryData(watchlistKeys.membership(['inst-1']), { 'inst-1': [] });
  });

  it('optimistically adds membership and increments the count, then rolls back', async () => {
    installApi([
      {
        match: '/api/watchlists/w1/items',
        method: 'POST',
        respond: () =>
          new Promise((resolve) => setTimeout(() => resolve(fail('boom', 'SERVER', 500)), 20)),
      },
    ]);

    const { result } = renderHook(() => useAddToWatchlist(), { wrapper: setup(queryClient) });

    act(() => {
      result.current.mutate({
        watchlistId: 'w1',
        list: { id: 'w1' },
        instrumentId: 'inst-1',
        instrument: { id: 'inst-1', symbol: 'X', name: 'X Co', instrumentType: 'equity' },
      });
    });

    await waitFor(() =>
      expect(queryClient.getQueryData(watchlistKeys.lists()).data[0].itemCount).toBe(3),
    );
    expect(queryClient.getQueryData(watchlistKeys.membership(['inst-1']))['inst-1']).toEqual([
      'w1',
    ]);

    await waitFor(() => expect(result.current.isError).toBe(true));
    await waitFor(() =>
      expect(queryClient.getQueryData(watchlistKeys.lists()).data[0].itemCount).toBe(2),
    );
    expect(queryClient.getQueryData(watchlistKeys.membership(['inst-1']))['inst-1']).toEqual([]);
  });

  it('optimistically removes a member and restores it on failure', async () => {
    queryClient.setQueryData(watchlistKeys.membership(['inst-1']), { 'inst-1': ['w1'] });
    installApi([
      {
        match: '/api/watchlists/w1/items/inst-1',
        method: 'DELETE',
        respond: fail('nope', 'SERVER', 500),
      },
    ]);

    const { result } = renderHook(() => useRemoveFromWatchlist(), {
      wrapper: setup(queryClient),
    });

    act(() => {
      result.current.mutate({ watchlistId: 'w1', instrumentId: 'inst-1' });
    });

    await waitFor(() =>
      expect(queryClient.getQueryData(watchlistKeys.lists()).data[0].itemCount).toBe(1),
    );
    await waitFor(() => expect(result.current.isError).toBe(true));
    await waitFor(() =>
      expect(queryClient.getQueryData(watchlistKeys.lists()).data[0].itemCount).toBe(2),
    );
    expect(queryClient.getQueryData(watchlistKeys.membership(['inst-1']))['inst-1']).toEqual([
      'w1',
    ]);
  });

  it('updates caches after a successful remove', async () => {
    queryClient.setQueryData(watchlistKeys.membership(['inst-1']), { 'inst-1': ['w1'] });
    installApi([
      {
        match: '/api/watchlists/w1/items/inst-1',
        method: 'DELETE',
        respond: ok({ removed: true }),
      },
      { match: '/api/watchlists', respond: ok(LISTS.data, LISTS.meta) },
    ]);

    const { result } = renderHook(() => useRemoveFromWatchlist(), {
      wrapper: setup(queryClient),
    });

    act(() => {
      result.current.mutate({ watchlistId: 'w1', instrumentId: 'inst-1' });
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(queryClient.getQueryData(watchlistKeys.membership(['inst-1']))['inst-1']).toEqual([]);
  });
});
