import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { fetchWatchlistItems } from '../../api/watchlists.js';
import { usePortfolioPollInterval } from '../trading/useOrders.js';
import { pollIntervalFor } from '../market/polling.js';
import { watchlistKeys } from './keys.js';

/** 30 s open, 5 min closed; hidden tabs never poll (query option below). */
export function watchlistPollInterval(marketState) {
  return pollIntervalFor(marketState);
}

/**
 * Items with adaptive polling: 30 s while the exchange is open, 5 min while it
 * is closed, and none in a hidden tab (refetchIntervalInBackground: false).
 * keepPreviousData prevents a flash of skeleton rows while sorting.
 */
export function useWatchlistItems(watchlistId, { sort = 'addedAt', order = 'desc' } = {}) {
  const interval = usePortfolioPollInterval();

  return useQuery({
    queryKey: watchlistKeys.items(watchlistId, { sort, order }),
    queryFn: ({ signal }) => fetchWatchlistItems(watchlistId, { sort, order }, { signal }),
    select: (response) => ({
      watchlist: response.data.watchlist,
      items: response.data.items,
      meta: response.meta,
    }),
    enabled: Boolean(watchlistId),
    placeholderData: keepPreviousData,
    refetchInterval: interval,
    refetchIntervalInBackground: false,
    staleTime: 15_000,
    retry: 1,
  });
}
