import { useQuery } from '@tanstack/react-query';
import { fetchQuotes } from '../../api/market.js';
import { makeRefetchInterval } from './polling.js';

const refetchInterval = makeRefetchInterval((data) => data?.meta?.marketState);

export function useQuotes(ids = [], { sparkline = false, enabled = true } = {}) {
  const list = Array.isArray(ids) ? ids.filter(Boolean) : [];

  return useQuery({
    queryKey: ['market', 'quotes', [...list].sort(), sparkline],
    queryFn: ({ signal }) => fetchQuotes({ ids: list, sparkline }, { signal }),
    enabled: enabled && list.length > 0,
    refetchInterval,
    refetchIntervalInBackground: false,
    retry: 1,
    staleTime: 15_000,
  });
}
