import { api } from '../lib/apiClient.js';
import { withQuery } from '../lib/withQuery.js';

export function fetchWallet({ signal } = {}) {
  return api.get('/api/wallet', { signal });
}

/** Returns `{ data, meta: { page, pageSize, total } }`. */
export function fetchWalletTransactions(
  { types, from, to, order, page, pageSize } = {},
  { signal } = {},
) {
  return api.getEnvelope(
    withQuery('/api/wallet/transactions', { types, from, to, order, page, pageSize }),
    { signal },
  );
}
