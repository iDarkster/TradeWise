import { useQuery } from '@tanstack/react-query';
import { fetchWatchlists } from '../../api/watchlists.js';
import { watchlistKeys } from './keys.js';

/** The user's lists. The server creates "My Watchlist" on first read. */
export function useWatchlists({ enabled = true } = {}) {
  return useQuery({
    queryKey: watchlistKeys.lists(),
    queryFn: ({ signal }) => fetchWatchlists({ signal }),
    enabled,
    staleTime: 60_000,
    retry: 1,
  });
}
