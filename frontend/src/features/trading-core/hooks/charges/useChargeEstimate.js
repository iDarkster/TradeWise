import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { fetchChargeEstimate } from '../../api/charges.js';
import { chargeKeys } from './keys.js';

function isReady(params) {
  if (!params?.instrumentId) return false;
  if (params.side !== 'BUY' && params.side !== 'SELL') return false;
  if (!Number.isInteger(params.quantity) || params.quantity < 1) return false;
  if (params.price === undefined || params.price === null) return true;
  return typeof params.price === 'string' && params.price !== '';
}

/**
 * Charge estimate for a valid request. Debouncing belongs to the caller; an
 * incomplete form simply does not query.
 */
export function useChargeEstimate(params, { enabled = true } = {}) {
  return useQuery({
    queryKey: chargeKeys.estimate(params),
    queryFn: ({ signal }) => fetchChargeEstimate(params, { signal }),
    enabled: enabled && isReady(params),
    placeholderData: keepPreviousData,
    staleTime: 15_000,
    retry: 1,
  });
}
