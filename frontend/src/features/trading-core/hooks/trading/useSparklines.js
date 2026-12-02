import { useQuery } from '@tanstack/react-query';
import { fetchQuotesEnvelope } from '../../api/market.js';
import { usePortfolioPollInterval } from './useOrders.js';

/**
 * 30-day sparkline closes for a batch of instruments: ONE /api/market/quotes
 * request with `sparkline=true`, returning `{ [instrumentId]: number[] }`.
 */
export function useSparklines(ids = []) {
  const list = Array.isArray(ids) ? ids.filter(Boolean) : [];
  const sorted = [...list].sort();
  const interval = usePortfolioPollInterval();

  return useQuery({
    queryKey: ['market', 'sparklines', sorted],
    queryFn: ({ signal }) => fetchQuotesEnvelope({ ids: sorted, sparkline: true }, { signal }),
    select: (response) => response.meta?.sparklines ?? {},
    enabled: list.length > 0,
    refetchInterval: interval,
    refetchIntervalInBackground: false,
    staleTime: 5 * 60_000,
    retry: 1,
  });
}
