import { useQuery } from '@tanstack/react-query';
import { fetchIndices } from '../../api/market.js';
import { makeRefetchInterval } from './polling.js';

const refetchInterval = makeRefetchInterval((data) => data?.meta?.marketState);

export function useIndices() {
  return useQuery({
    queryKey: ['market', 'indices'],
    queryFn: ({ signal }) => fetchIndices({ signal }),
    refetchInterval,
    refetchIntervalInBackground: false,
    retry: 1,
    staleTime: 15_000,
  });
}
