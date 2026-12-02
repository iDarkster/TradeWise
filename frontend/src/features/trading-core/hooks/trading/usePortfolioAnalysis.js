import { useQuery } from '@tanstack/react-query';
import { fetchPortfolioAllocation, fetchPortfolioAnalysis } from '../../api/trading.js';
import { portfolioKeys } from './keys.js';
import { usePortfolioPollInterval } from './useOrders.js';

/** Portfolio analysis, polled exactly like the holdings page. */
export function usePortfolioAnalysis({ enabled = true } = {}) {
  const interval = usePortfolioPollInterval();

  return useQuery({
    queryKey: portfolioKeys.analysis(),
    queryFn: ({ signal }) => fetchPortfolioAnalysis({ signal }),
    enabled,
    refetchInterval: interval,
    refetchIntervalInBackground: false,
    staleTime: 15_000,
    retry: 1,
  });
}

/** Allocation is a separate request so one failing card cannot break the page. */
export function usePortfolioAllocation({ enabled = true } = {}) {
  const interval = usePortfolioPollInterval();

  return useQuery({
    queryKey: portfolioKeys.allocation(),
    queryFn: ({ signal }) => fetchPortfolioAllocation({ signal }),
    enabled,
    refetchInterval: interval,
    refetchIntervalInBackground: false,
    staleTime: 15_000,
    retry: 1,
  });
}
