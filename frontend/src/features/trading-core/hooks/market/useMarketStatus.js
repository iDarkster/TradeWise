import { useQuery } from '@tanstack/react-query';
import { fetchMarketStatus } from '../../api/market.js';
import { makeRefetchInterval } from './polling.js';

const refetchInterval = makeRefetchInterval((data) => data?.state);

export function useMarketStatus() {
  return useQuery({
    queryKey: ['market', 'status'],
    queryFn: ({ signal }) => fetchMarketStatus({ signal }),
    refetchInterval,
    refetchIntervalInBackground: false,
    retry: 1,
    staleTime: 15_000,
  });
}
