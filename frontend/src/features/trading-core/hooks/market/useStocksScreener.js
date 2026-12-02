import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { fetchStocks } from '../../api/market.js';
import { useMarketStatus } from './useMarketStatus.js';

/**
 * Server-side stocks screener. Sorting, searching and pagination all happen in
 * SQL; changing a filter keeps the previous page visible only long enough for
 * the new one to arrive.
 */
export function useStocksScreener({
  q,
  sector,
  sort,
  order,
  page = 1,
  pageSize = 20,
  sparkline = true,
} = {}) {
  const status = useMarketStatus();
  const open = status.data?.state === 'open';

  return useQuery({
    queryKey: ['market', 'stocks', q ?? '', sector ?? '', sort ?? '', order ?? '', page, pageSize],
    queryFn: ({ signal }) =>
      fetchStocks({ q, sector, sort, order, page, pageSize, sparkline }, { signal }),
    placeholderData: keepPreviousData,
    retry: 1,
    staleTime: 30_000,
    refetchInterval: open ? 60_000 : false,
    refetchIntervalInBackground: false,
  });
}
