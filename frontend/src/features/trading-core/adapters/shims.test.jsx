import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { api } from '../lib/apiClient.js';
import { ApiError } from '../../../lib/api/errors.js';
import { setCsrfToken } from '../../../lib/api/client.js';
import { useAuthStore } from '../../../stores/authStore.js';
import { useAuth } from './useAuth.js';
import { subscribeToTheme } from './useTheme.js';

function jsonResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? 'OK' : 'Error',
    json: async () => body,
  };
}

describe('api shim', () => {
  beforeEach(() => {
    setCsrfToken(null);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    setCsrfToken(null);
  });

  it('preserves the full envelope including meta for getEnvelope', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse({
          success: true,
          data: [{ symbol: 'RELIANCE' }],
          meta: { total: 1, dataNotice: 'delayed' },
        }),
      ),
    );
    const envelope = await api.getEnvelope('/api/market/stocks');
    expect(envelope.data).toEqual([{ symbol: 'RELIANCE' }]);
    expect(envelope.meta.total).toBe(1);
    expect(envelope.meta.dataNotice).toBe('delayed');
  });

  it('returns only data for get and sends the CSRF header on unsafe methods only', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ success: true, data: { ok: true } }));
    vi.stubGlobal('fetch', fetchMock);
    setCsrfToken('csrf-123');

    await api.get('/api/market/status');
    let headers = fetchMock.mock.calls[0][1].headers;
    expect(headers.get('X-CSRF-Token')).toBeNull();

    await api.getEnvelope('/api/market/status', { method: 'POST' });
    headers = fetchMock.mock.calls[1][1].headers;
    expect(headers.get('X-CSRF-Token')).toBe('csrf-123');
  });

  it('maps OLD error envelopes to ApiError', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse(
          { success: false, error: { code: 'NOT_FOUND', message: 'Missing', details: { x: 1 } } },
          404,
        ),
      ),
    );
    await expect(api.get('/api/market/x')).rejects.toMatchObject({
      name: 'ApiError',
      status: 404,
      code: 'NOT_FOUND',
      details: { x: 1 },
    });
    await expect(api.get('/api/market/x')).rejects.toBeInstanceOf(ApiError);
  });

  it('delegates 401 to the caller without inventing a refresh flow', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse({ success: false, error: { code: 'UNAUTHENTICATED', message: 'No' } }, 401),
      ),
    );
    await expect(api.get('/api/market/status')).rejects.toMatchObject({ status: 401 });
  });
});

function AuthProbe() {
  const auth = useAuth();
  return <span data-testid="out">{`${auth.status}:${auth.user?.role ?? 'none'}:${auth.user?.fullName ?? ''}`}</span>;
}

describe('useAuth adapter', () => {
  afterEach(() => {
    useAuthStore.setState({ user: null, status: 'idle', isAuthenticated: false, isAdmin: false });
  });

  it('maps role casing, status and fullName', () => {
    act(() => {
      useAuthStore.getState().setAuth({
        id: 'u1',
        email: 'a@b.c',
        username: 'ab',
        fullName: 'Alice',
        role: 'ADMIN',
      });
    });
    render(<AuthProbe />);
    expect(screen.getByTestId('out')).toHaveTextContent('authenticated:admin:Alice');
  });

  it('reports loading for idle/loading and unauthenticated otherwise', () => {
    useAuthStore.setState({ status: 'idle', user: null, isAuthenticated: false, isAdmin: false });
    const { rerender } = render(<AuthProbe />);
    expect(screen.getByTestId('out')).toHaveTextContent('loading:none:');

    act(() => useAuthStore.setState({ status: 'unauthenticated' }));
    rerender(<AuthProbe />);
    expect(screen.getByTestId('out')).toHaveTextContent('unauthenticated:none:');
  });
});

describe('subscribeToTheme', () => {
  it('observes OLD is mechanism (data-theme on <html>)', async () => {
    const calls = [];
    const unsubscribe = subscribeToTheme(() => calls.push(document.documentElement.getAttribute('data-theme')));
    document.documentElement.setAttribute('data-theme', 'dark');
    await new Promise((resolve) => setTimeout(resolve, 0));
    unsubscribe();
    document.documentElement.setAttribute('data-theme', 'light');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(calls).toContain('dark');
    expect(calls.at(-1)).toBe('dark');
  });
});
