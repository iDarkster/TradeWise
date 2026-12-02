import { useQuery } from '@tanstack/react-query';
import { fetchIndexBySymbol } from '../../api/market.js';
import { makeRefetchInterval } from './polling.js';

const refetchInterval = makeRefetchInterval((data) => data?.quote?.marketState);

/**
 * /indices/:symbol resolves through the single index endpoint (A1 of the
 * market API), so the page no longer does search-then-load.
 */
export function useIndexBySymbol(symbol) {
  return useQuery({
    queryKey: ['market', 'index', symbol],
    queryFn: ({ signal }) => fetchIndexBySymbol(symbol, { signal }),
    enabled: Boolean(symbol),
    refetchInterval,
    refetchIntervalInBackground: false,
    retry: (failureCount, error) => error?.status !== 404 && failureCount < 1,
    staleTime: 15_000,
  });
}
