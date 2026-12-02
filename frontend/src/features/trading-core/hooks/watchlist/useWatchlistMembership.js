import { useQuery } from '@tanstack/react-query';
import { fetchWatchlistMembership } from '../../api/watchlists.js';
import { watchlistKeys } from './keys.js';

/** `instrumentIds` -> the caller's lists containing each instrument. */
export function useWatchlistMembership(instrumentIds = [], { enabled = true } = {}) {
  const ids = [...new Set(instrumentIds.filter(Boolean))].sort();

  return useQuery({
    queryKey: watchlistKeys.membership(ids),
    queryFn: ({ signal }) => fetchWatchlistMembership(ids, { signal }),
    enabled: enabled && ids.length > 0,
    staleTime: 60_000,
    retry: 1,
  });
}
