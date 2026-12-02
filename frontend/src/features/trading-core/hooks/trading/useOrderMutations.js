import { useMutation } from '@tanstack/react-query';
import { cancelOrder, placeOrder } from '../../api/trading.js';

/**
 * Placement. Invalidations are deliberately NOT here: the review flow decides
 * when a trade actually happened (a REJECTED 201 changes nothing to refresh).
 */
export function usePlaceOrder() {
  return useMutation({ mutationFn: (body) => placeOrder(body) });
}

export function useCancelOrder() {
  return useMutation({ mutationFn: (id) => cancelOrder(id) });
}
