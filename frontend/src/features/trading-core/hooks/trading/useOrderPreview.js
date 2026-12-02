import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { fetchOrderPreview } from '../../api/trading.js';
import { tradingKeys } from './keys.js';

const PRICE_PATTERN = /^\d{1,14}(\.\d{1,4})?$/;

export function isPreviewReady(params) {
  if (!params?.instrumentId) return false;
  if (params.side !== 'BUY' && params.side !== 'SELL') return false;
  if (params.orderType !== 'MARKET' && params.orderType !== 'LIMIT') return false;
  if (!Number.isInteger(params.quantity) || params.quantity < 1 || params.quantity > 1_000_000) {
    return false;
  }
  if (params.orderType === 'LIMIT') {
    return typeof params.limitPrice === 'string' && PRICE_PATTERN.test(params.limitPrice);
  }
  return true;
}

export function previewBody(params) {
  return {
    instrumentId: params.instrumentId,
    side: params.side,
    orderType: params.orderType,
    quantity: params.quantity,
    ...(params.orderType === 'LIMIT' ? { limitPrice: params.limitPrice } : {}),
  };
}

/**
 * POST /api/orders/preview as a query. The caller debounces its inputs, so one
 * settled form produces one request. 4xx answers are final (no retry).
 */
export function useOrderPreview(params, { enabled = true } = {}) {
  return useQuery({
    queryKey: tradingKeys.preview(params),
    queryFn: ({ signal }) => fetchOrderPreview(previewBody(params), { signal }),
    enabled: enabled && isPreviewReady(params),
    placeholderData: keepPreviousData,
    staleTime: 10_000,
    retry: (failureCount, error) => (error?.status >= 500 ? failureCount < 1 : false),
  });
}
