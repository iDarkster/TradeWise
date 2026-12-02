import { api } from '../lib/apiClient.js';

export function fetchChargeSchedule({ signal } = {}) {
  return api.get('/api/charges/schedule', { signal });
}

/**
 * `price` is a decimal string. Omitting it asks the API for the current market
 * price; it is never sent as an empty string.
 */
export function fetchChargeEstimate({ instrumentId, side, quantity, price }, { signal } = {}) {
  return api.post(
    '/api/charges/estimate',
    {
      instrumentId,
      side,
      quantity,
      ...(price === undefined || price === null || price === '' ? {} : { price }),
    },
    { signal },
  );
}
