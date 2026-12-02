import { useQuery } from '@tanstack/react-query';
import { fetchOrder, fetchOrders } from '../../api/trading.js';
import { useMarketStatus } from '../market/index.js';
import { pollIntervalFor } from '../market/polling.js';
import { orderKeys } from './keys.js';

/** 30s while the exchange is open, 5min otherwise, never in a hidden tab. */
export function usePortfolioPollInterval() {
  const status = useMarketStatus();
  return pollIntervalFor(status.data?.state);
}

/** Paged orders. `status` may be one value, an array or undefined. */
export function useOrders(params = {}, { enabled = true } = {}) {
  const interval = usePortfolioPollInterval();

  return useQuery({
    queryKey: orderKeys.list(params),
    queryFn: ({ signal }) => fetchOrders(params, { signal }),
    enabled,
    refetchInterval: params.poll === false ? false : interval,
    refetchIntervalInBackground: false,
    staleTime: 15_000,
    retry: 1,
  });
}

/** The open-orders list polls every 15 seconds while it is visible. */
export function useOpenOrders() {
  return useQuery({
    queryKey: orderKeys.list({ status: ['PENDING'], page: 1, pageSize: 50 }),
    queryFn: ({ signal }) =>
      fetchOrders({ status: ['PENDING'], page: 1, pageSize: 50 }, { signal }),
    refetchInterval: 15_000,
    refetchIntervalInBackground: false,
    staleTime: 5_000,
    retry: 1,
  });
}

export function useOrder(id, { enabled = true } = {}) {
  return useQuery({
    queryKey: orderKeys.detail(id),
    queryFn: ({ signal }) => fetchOrder(id, { signal }),
    enabled: enabled && Boolean(id),
    retry: (failureCount, error) => error?.status !== 404 && failureCount < 1,
    staleTime: 30_000,
  });
}

/** `GET /api/orders?status=PENDING&pageSize=1` -> meta.total. */
export function usePendingOrdersCount({ enabled = true } = {}) {
  const interval = usePortfolioPollInterval();

  return useQuery({
    queryKey: orderKeys.pendingCount(),
    queryFn: ({ signal }) => fetchOrders({ status: ['PENDING'], page: 1, pageSize: 1 }, { signal }),
    select: (response) => response.meta?.total ?? 0,
    enabled,
    refetchInterval: interval,
    refetchIntervalInBackground: false,
    staleTime: 15_000,
    retry: 1,
  });
}
