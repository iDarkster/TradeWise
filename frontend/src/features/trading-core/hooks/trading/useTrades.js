import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { fetchTrades, fetchTradesExport } from '../../api/trading.js';
import { downloadBlob } from '../../lib/apiClient.js';
import { tradeKeys } from './keys.js';
import { useToast } from '../../providers/toast-context.js';

/** Executed trades (trade history). Deliberately not polled: they are final. */
export function useTrades(params = {}, { enabled = true } = {}) {
  return useQuery({
    queryKey: tradeKeys.list(params),
    queryFn: ({ signal }) => fetchTrades(params, { signal }),
    enabled,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    retry: 1,
  });
}

/**
 * CSV export mutation. The file is downloaded through a temporary object URL;
 * success and failure are announced with the app toast.
 */
export function useTradesExport() {
  const { toast } = useToast();

  return useMutation({
    mutationFn: (params) => fetchTradesExport(params),
    onSuccess({ blob, filename, truncated }) {
      const name = filename || 'tradewise-trades.csv';
      downloadBlob(blob, name);
      toast({
        title: `Downloaded ${name}`,
        description: truncated ? 'Showing the first 10,000 trades' : undefined,
        tone: 'success',
      });
    },
    onError(error) {
      toast({
        title: 'Could not download the CSV',
        description: error?.message,
        tone: 'danger',
      });
    },
  });
}
