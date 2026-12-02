import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { fetchPosition, fetchPositions, fetchPositionsSummary } from '../../api/trading.js';
import { positionKeys } from './keys.js';
import { usePortfolioPollInterval } from './useOrders.js';

/** Paged positions with the same adaptive polling as holdings. */
export function usePositions(params = {}, { enabled = true } = {}) {
  const interval = usePortfolioPollInterval();

  return useQuery({
    queryKey: positionKeys.list(params),
    queryFn: ({ signal }) => fetchPositions(params, { signal }),
    enabled,
    placeholderData: keepPreviousData,
    refetchInterval: interval,
    refetchIntervalInBackground: false,
    staleTime: 15_000,
    retry: 1,
  });
}

/** One position and its chronological trades. */
export function usePosition(id, { enabled = true } = {}) {
  const interval = usePortfolioPollInterval();

  return useQuery({
    queryKey: positionKeys.detail(id),
    queryFn: ({ signal }) => fetchPosition(id, { signal }),
    enabled: enabled && Boolean(id),
    refetchInterval: interval,
    refetchIntervalInBackground: false,
    staleTime: 15_000,
    retry: (failureCount, error) => error?.status !== 404 && failureCount < 1,
  });
}

/** Lifecycle counts, win rate, realised P&L and best/worst round trips. */
export function usePositionsSummary({ enabled = true } = {}) {
  const interval = usePortfolioPollInterval();

  return useQuery({
    queryKey: positionKeys.summary(),
    queryFn: ({ signal }) => fetchPositionsSummary({ signal }),
    enabled,
    refetchInterval: interval,
    refetchIntervalInBackground: false,
    staleTime: 15_000,
    retry: 1,
  });
}
