import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { fetchSearch } from '../../api/market.js';

/**
 * Instrument search. Debouncing belongs to the caller (the overlay debounces
 * the raw input by 250ms before it reaches this hook).
 */
export function useSearch({ q, type, limit = 8 } = {}, { enabled = true } = {}) {
  const term = (q ?? '').trim();

  return useQuery({
    queryKey: ['market', 'search', term, type ?? 'all', limit],
    queryFn: ({ signal }) => fetchSearch({ q: term, type, limit }, { signal }),
    enabled: enabled && term.length >= 1,
    retry: 1,
    staleTime: 30_000,
    placeholderData: keepPreviousData,
  });
}
