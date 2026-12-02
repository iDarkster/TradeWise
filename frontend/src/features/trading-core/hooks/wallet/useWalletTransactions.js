import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { fetchWalletTransactions } from '../../api/wallet.js';
import { walletKeys } from './keys.js';

/** Paged wallet history; changing a filter keeps the old page until the new one lands. */
export function useWalletTransactions(params = {}, { enabled = true } = {}) {
  return useQuery({
    queryKey: walletKeys.transactions(params),
    queryFn: ({ signal }) => fetchWalletTransactions(params, { signal }),
    placeholderData: keepPreviousData,
    staleTime: 15_000,
    retry: 1,
    enabled,
  });
}
