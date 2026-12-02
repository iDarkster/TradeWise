import { useQuery } from '@tanstack/react-query';
import { fetchMovers } from '../../api/market.js';
import { makeRefetchInterval } from './polling.js';

const refetchInterval = makeRefetchInterval((data) => data?.meta?.marketState);

export function useMovers(
  type = 'gainers',
  limit = 10,
  { enabled = true, sparkline = false } = {},
) {
  return useQuery({
    queryKey: ['market', 'movers', type, limit, sparkline],
    queryFn: ({ signal }) => fetchMovers({ type, limit, sparkline }, { signal }),
    enabled,
    refetchInterval,
    refetchIntervalInBackground: false,
    retry: 1,
    staleTime: 30_000,
  });
}
