import { orderKeys, portfolioKeys, positionKeys, tradeKeys, tradingKeys } from './keys.js';
import { walletKeys } from '../wallet/keys.js';

/**
 * Everything a completed (or cancelled) trade can change within the in-scope
 * trading modules: wallet cash, portfolio holdings/summary/analysis, orders,
 * positions, trades and previews. Out-of-scope notification/analytics
 * invalidation and delayed timers are excluded.
 */
export function invalidateAfterTrade(queryClient) {
  queryClient.invalidateQueries({ queryKey: walletKeys.all });
  queryClient.invalidateQueries({ queryKey: portfolioKeys.all });
  queryClient.invalidateQueries({ queryKey: orderKeys.all });
  queryClient.invalidateQueries({ queryKey: positionKeys.all });
  queryClient.invalidateQueries({ queryKey: tradeKeys.all });
  queryClient.invalidateQueries({ queryKey: tradingKeys.all });
}
