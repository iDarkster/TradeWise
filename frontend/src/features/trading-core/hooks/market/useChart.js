import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { fetchChart } from '../../api/market.js';

/**
 * Chart data for one range. The previous range stays on screen while the next
 * one loads (`keepPreviousData`), and only the live 1D chart polls.
 */
export function useChart(instrumentId, range, { marketState } = {}) {
  return useQuery({
    queryKey: ['market', 'chart', instrumentId, range],
    queryFn: ({ signal }) => fetchChart(instrumentId, range, { signal }),
    enabled: Boolean(instrumentId && range),
    placeholderData: keepPreviousData,
    retry: 1,
    staleTime: 15_000,
    refetchInterval: range === '1D' && marketState === 'open' ? 60_000 : false,
    refetchIntervalInBackground: false,
  });
}
