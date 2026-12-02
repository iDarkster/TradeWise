import { useQuery } from '@tanstack/react-query';
import { fetchTradingConfig } from '../../api/trading.js';
import { tradingKeys } from './keys.js';

/** The public trading rules; they change only when an admin saves them. */
export function useTradingConfig({ enabled = true } = {}) {
  return useQuery({
    queryKey: tradingKeys.config(),
    queryFn: ({ signal }) => fetchTradingConfig({ signal }),
    staleTime: 5 * 60_000,
    retry: 1,
    enabled,
  });
}
