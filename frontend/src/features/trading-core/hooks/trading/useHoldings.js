import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { fetchHoldingForInstrument, fetchHoldings } from '../../api/trading.js';
import { portfolioKeys } from './keys.js';
import { usePortfolioPollInterval } from './useOrders.js';

/** Valued holdings. Returns `{ data, meta }` (meta = freshness flags). */
export function useHoldings(params = {}, { enabled = true } = {}) {
  const interval = usePortfolioPollInterval();

  return useQuery({
    queryKey: portfolioKeys.holdings(params),
    queryFn: ({ signal }) => fetchHoldings(params, { signal }),
    enabled,
    refetchInterval: interval,
    refetchIntervalInBackground: false,
    staleTime: 15_000,
    retry: 1,
  });
}

/**
 * The user's holding for one instrument. `data.holding === null` means "not
 * held" — a normal state for the BUY side of the trade panel.
 */
export function useHoldingForInstrument(instrumentId, { enabled = true } = {}) {
  const interval = usePortfolioPollInterval();

  return useQuery({
    queryKey: portfolioKeys.holding(instrumentId),
    queryFn: ({ signal }) => fetchHoldingForInstrument(instrumentId, { signal }),
    enabled: enabled && Boolean(instrumentId),
    placeholderData: keepPreviousData,
    refetchInterval: interval,
    refetchIntervalInBackground: false,
    staleTime: 15_000,
    retry: 1,
  });
}
