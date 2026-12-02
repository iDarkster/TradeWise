import { useQuery } from '@tanstack/react-query';
import { fetchWallet } from '../../api/wallet.js';
import { walletKeys } from './keys.js';

/** The signed-in user's virtual wallet; refetched whenever the tab regains focus. */
export function useWallet({ enabled = true } = {}) {
  return useQuery({
    queryKey: walletKeys.summary(),
    queryFn: ({ signal }) => fetchWallet({ signal }),
    staleTime: 30_000,
    refetchOnWindowFocus: true,
    retry: 1,
    enabled,
  });
}
