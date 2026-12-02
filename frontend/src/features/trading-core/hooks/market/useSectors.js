import { useQuery } from '@tanstack/react-query';
import { fetchSectors } from '../../api/market.js';
import { useMarketStatus } from './useMarketStatus.js';

/** Sector performance, newest first (API default sort). */
export function useSectors({ sort = 'avgChangePercent', order = 'desc' } = {}) {
  const status = useMarketStatus();
  const open = status.data?.state === 'open';

  return useQuery({
    queryKey: ['market', 'sectors', sort, order],
    queryFn: ({ signal }) => fetchSectors({ sort, order }, { signal }),
    retry: 1,
    staleTime: 30_000,
    refetchInterval: open ? 60_000 : false,
    refetchIntervalInBackground: false,
  });
}
