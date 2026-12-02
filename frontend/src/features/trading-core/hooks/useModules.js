import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/apiClient.js';

export const moduleKeys = {
  all: ['trading-core', 'modules'],
};

export function useModules({ enabled = true } = {}) {
  const query = useQuery({
    queryKey: moduleKeys.all,
    queryFn: ({ signal }) => api.get('/api/trading-core/modules', { signal }),
    enabled,
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });

  const modules = Array.isArray(query.data?.modules) ? query.data.modules : null;

  return {
    ...query,
    modules,
    schedulerEnabled: Boolean(query.data?.schedulerEnabled),
    hasModule: (name) => (modules ? modules.includes(name) : true),
  };
}
