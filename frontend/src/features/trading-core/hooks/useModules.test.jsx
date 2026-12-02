import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { fail, installApi, ok } from '../test/apiMock.js';
import { useModules } from './useModules.js';

function wrapperFor() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  return ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

afterEach(() => {
  // apiMock stubs fetch; cleanup runs in setup.
});

describe('useModules', () => {
  it('returns enabled module flags from /api/trading-core/modules', async () => {
    installApi([
      {
        match: '/api/trading-core/modules',
        respond: ok({ modules: ['market', 'wallet'], schedulerEnabled: true }),
      },
    ]);

    const { result } = renderHook(() => useModules(), { wrapper: wrapperFor() });

    await waitFor(() => expect(result.current.modules).toEqual(['market', 'wallet']));
    expect(result.current.schedulerEnabled).toBe(true);
    expect(result.current.hasModule('market')).toBe(true);
    expect(result.current.hasModule('wallet')).toBe(true);
    expect(result.current.hasModule('trading')).toBe(false);
    expect(result.current.hasModule('watchlist')).toBe(false);
  });

  it('defaults hasModule to true before modules resolve or if request fails', async () => {
    installApi([{ match: '/api/trading-core/modules', respond: fail('Down', 'DOWN', 500) }]);

    const { result } = renderHook(() => useModules(), { wrapper: wrapperFor() });
    expect(result.current.hasModule('trading')).toBe(true);

    await waitFor(() => expect(result.current.isError).toBe(true), { timeout: 3000 });
    expect(result.current.modules).toBeNull();
    expect(result.current.hasModule('trading')).toBe(true);
  });
});
