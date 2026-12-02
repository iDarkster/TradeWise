import { useQuery } from '@tanstack/react-query';
import { fetchPortfolioSummary } from '../api/trading.js';
import { portfolioKeys } from './trading/keys.js';
import { usePortfolioPollInterval } from './trading/useOrders.js';

/**
 * Portfolio summary adapter.
 *
 * Public contract:
 *   { status: 'loading' }
 *   { status: 'error', error, refetch }
 *   { status: 'empty' }        // no holdings — nothing invested yet
 *   { status: 'success', data: {
 *       currentValue, investedValue,
 *       oneDayReturn, oneDayReturnPercent,
 *       totalReturn, totalReturnPercent,
 *       realizedPnl, totalChargesPaid, holdingsCount,
 *       wallet, asOf, isStale, incompleteValuation,
 *     } }
 *
 * All money values stay decimal strings from GET /api/portfolio/summary.
 */
export function usePortfolioSummary() {
  const interval = usePortfolioPollInterval();
  const query = useQuery({
    queryKey: portfolioKeys.summary(),
    queryFn: ({ signal }) => fetchPortfolioSummary({ signal }),
    refetchInterval: interval,
    refetchIntervalInBackground: false,
    staleTime: 15_000,
    retry: 1,
  });

  if (query.isPending) return { status: 'loading' };

  if (query.isError) {
    return { status: 'error', error: query.error, refetch: () => query.refetch() };
  }

  const summary = query.data;
  if (!summary || summary.holdingsCount === 0) {
    return { status: 'empty' };
  }

  return {
    status: 'success',
    data: {
      currentValue: summary.currentValue,
      investedValue: summary.investedAmount,
      oneDayReturn: summary.dayChange,
      oneDayReturnPercent: summary.dayChangePercent,
      totalReturn: summary.unrealizedPnl,
      totalReturnPercent: summary.unrealizedPnlPercent,
      realizedPnl: summary.realizedPnl,
      totalChargesPaid: summary.totalChargesPaid,
      holdingsCount: summary.holdingsCount,
      wallet: summary.wallet,
      asOf: summary.asOf,
      isStale: summary.isStale,
      incompleteValuation: summary.incompleteValuation,
    },
    refetch: () => query.refetch(),
  };
}
