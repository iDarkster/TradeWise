import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  addWatchlistItem,
  createWatchlist,
  deleteWatchlist,
  removeWatchlistItem,
  renameWatchlist,
} from '../../api/watchlists.js';
import { watchlistKeys } from './keys.js';

/**
 * Optimistic cache helpers. Every mutation snapshots exactly the caches it
 * touches, rolls them back on failure and invalidates on settle so the server
 * remains the source of truth.
 */
function patchMembership(queryClient, instrumentId, watchlistId, add) {
  queryClient.setQueryData(watchlistKeys.membership([instrumentId]), (current) => {
    const map = { ...(current ?? {}) };
    const ids = new Set(map[instrumentId] ?? []);
    if (add) ids.add(watchlistId);
    else ids.delete(watchlistId);
    map[instrumentId] = [...ids];
    return map;
  });
}

function patchListCount(queryClient, watchlistId, delta) {
  queryClient.setQueryData(watchlistKeys.lists(), (current) => {
    if (!current?.data) return current;
    return {
      ...current,
      data: current.data.map((list) =>
        list.id === watchlistId
          ? { ...list, itemCount: Math.max(0, (list.itemCount ?? 0) + delta) }
          : list,
      ),
    };
  });
}

function snapshot(queryClient, watchlistId, instrumentId) {
  return {
    lists: queryClient.getQueryData(watchlistKeys.lists()),
    membership: instrumentId
      ? queryClient.getQueryData(watchlistKeys.membership([instrumentId]))
      : undefined,
    items: watchlistId
      ? queryClient.getQueriesData({ queryKey: watchlistKeys.itemsBase(watchlistId) })
      : [],
  };
}

function snapshotWithKey(queryClient, watchlistId, instrumentId) {
  const context = snapshot(queryClient, watchlistId, instrumentId);
  context.membershipKey = instrumentId ? watchlistKeys.membership([instrumentId]) : null;
  return context;
}

function restoreAll(queryClient, context) {
  if (context.lists !== undefined) queryClient.setQueryData(watchlistKeys.lists(), context.lists);
  if (context.membershipKey && context.membership !== undefined) {
    queryClient.setQueryData(context.membershipKey, context.membership);
  }
  for (const [key, data] of context.items) queryClient.setQueryData(key, data);
}

/** Adds one instrument to one list; the API is idempotent. */
export function useAddToWatchlist() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ watchlistId, instrumentId }) => addWatchlistItem(watchlistId, instrumentId),
    onMutate: ({ instrument, watchlistId, instrumentId }) => {
      const context = snapshotWithKey(queryClient, watchlistId, instrumentId);
      patchMembership(queryClient, instrumentId, watchlistId, true);
      patchListCount(queryClient, watchlistId, 1);

      if (instrument) {
        queryClient.setQueriesData(
          { queryKey: watchlistKeys.itemsBase(watchlistId) },
          (current) => {
            if (!current?.items) return current;
            if (current.items.some((item) => item.instrument.id === instrumentId)) return current;
            return {
              ...current,
              items: [
                {
                  itemId: `optimistic-${instrumentId}`,
                  addedAt: new Date().toISOString(),
                  instrument,
                  quote: instrument.quote ?? null,
                  sparkline: [],
                },
                ...current.items,
              ],
              meta: { ...(current.meta ?? {}), count: (current.meta?.count ?? 0) + 1 },
            };
          },
        );
      }

      return context;
    },
    onError: (_error, _variables, context) => restoreAll(queryClient, context),
    onSettled: (_data, _error, { watchlistId, instrumentId }) => {
      queryClient.invalidateQueries({ queryKey: watchlistKeys.lists() });
      queryClient.invalidateQueries({ queryKey: watchlistKeys.memberships() });
      queryClient.invalidateQueries({ queryKey: watchlistKeys.itemsBase(watchlistId) });
      if (instrumentId) {
        queryClient.invalidateQueries({ queryKey: watchlistKeys.membership([instrumentId]) });
      }
    },
  });
}

/** Removes one instrument; the API is idempotent. */
export function useRemoveFromWatchlist() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ watchlistId, instrumentId }) => removeWatchlistItem(watchlistId, instrumentId),
    onMutate: ({ watchlistId, instrumentId }) => {
      const context = snapshotWithKey(queryClient, watchlistId, instrumentId);
      patchMembership(queryClient, instrumentId, watchlistId, false);
      patchListCount(queryClient, watchlistId, -1);

      queryClient.setQueriesData({ queryKey: watchlistKeys.itemsBase(watchlistId) }, (current) => {
        if (!current?.items) return current;
        return {
          ...current,
          items: current.items.filter((item) => item.instrument.id !== instrumentId),
          meta: {
            ...(current.meta ?? {}),
            count: Math.max(0, (current.meta?.count ?? 1) - 1),
          },
        };
      });

      return context;
    },
    onError: (_error, _variables, context) => restoreAll(queryClient, context),
    onSettled: (_data, _error, { watchlistId, instrumentId }) => {
      queryClient.invalidateQueries({ queryKey: watchlistKeys.lists() });
      queryClient.invalidateQueries({ queryKey: watchlistKeys.memberships() });
      queryClient.invalidateQueries({ queryKey: watchlistKeys.itemsBase(watchlistId) });
      if (instrumentId) {
        queryClient.invalidateQueries({ queryKey: watchlistKeys.membership([instrumentId]) });
      }
    },
  });
}

export function useCreateWatchlist() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (name) => createWatchlist(name),
    onSuccess: (created) => {
      queryClient.setQueryData(watchlistKeys.lists(), (current) => {
        if (!current?.data) return current;
        return { ...current, data: [...current.data, created] };
      });
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: watchlistKeys.lists() });
    },
  });
}

export function useRenameWatchlist() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ watchlistId, name }) => renameWatchlist(watchlistId, name),
    onMutate: ({ watchlistId, name }) => {
      const context = snapshotWithKey(queryClient, watchlistId, null);
      queryClient.setQueryData(watchlistKeys.lists(), (current) => {
        if (!current?.data) return current;
        return {
          ...current,
          data: current.data.map((list) => (list.id === watchlistId ? { ...list, name } : list)),
        };
      });
      queryClient.setQueriesData({ queryKey: watchlistKeys.itemsBase(watchlistId) }, (current) => {
        if (!current?.watchlist) return current;
        return { ...current, watchlist: { ...current.watchlist, name } };
      });
      return context;
    },
    onError: (_error, _variables, context) => restoreAll(queryClient, context),
    onSettled: (_data, _error, { watchlistId }) => {
      queryClient.invalidateQueries({ queryKey: watchlistKeys.lists() });
      queryClient.invalidateQueries({ queryKey: watchlistKeys.itemsBase(watchlistId) });
    },
  });
}

export function useDeleteWatchlist() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ watchlistId }) => deleteWatchlist(watchlistId),
    onMutate: ({ watchlistId }) => {
      const context = snapshotWithKey(queryClient, watchlistId, null);
      queryClient.setQueryData(watchlistKeys.lists(), (current) => {
        if (!current?.data) return current;
        return { ...current, data: current.data.filter((list) => list.id !== watchlistId) };
      });
      queryClient.removeQueries({ queryKey: watchlistKeys.itemsBase(watchlistId) });
      return context;
    },
    onError: (_error, _variables, context) => restoreAll(queryClient, context),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: watchlistKeys.all });
    },
  });
}
