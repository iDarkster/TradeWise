import { useQuery } from '@tanstack/react-query';
import { fetchChargeSchedule } from '../../api/charges.js';
import { chargeKeys } from './keys.js';

/** The active charge schedule; changes rarely, so it is cached for 5 minutes. */
export function useChargeSchedule({ enabled = true } = {}) {
  return useQuery({
    queryKey: chargeKeys.schedule(),
    queryFn: ({ signal }) => fetchChargeSchedule({ signal }),
    staleTime: 5 * 60_000,
    retry: 1,
    enabled,
  });
}
