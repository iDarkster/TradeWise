import { useQuery } from '@tanstack/react-query';
import { fetchInstrumentBySymbol } from '../../api/market.js';
import { makeRefetchInterval } from './polling.js';

const refetchInterval = makeRefetchInterval(
  (data) => data?.quote?.marketState ?? data?.marketState,
);

export function useInstrumentBySymbol(exchange, symbol) {
  return useQuery({
    queryKey: ['market', 'instrument', exchange, symbol],
    queryFn: ({ signal }) => fetchInstrumentBySymbol({ exchange, symbol }, { signal }),
    enabled: Boolean(exchange && symbol),
    refetchInterval,
    refetchIntervalInBackground: false,
    // A 404 is final: retrying only delays the not-found state.
    retry: (failureCount, error) => error?.status !== 404 && failureCount < 1,
    staleTime: 15_000,
  });
}
