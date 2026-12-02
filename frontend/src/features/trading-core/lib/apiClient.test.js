import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setCsrfToken } from '../../../lib/api/client.js';
import { api } from './apiClient.js';

function jsonResponse(payload, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status >= 200 && status < 300 ? 'OK' : 'Error',
    json: async () => payload,
  };
}

describe('apiClient CSRF and mutation semantics', () => {
  beforeEach(() => {
    setCsrfToken(null);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    setCsrfToken(null);
  });

  it('sends X-CSRF-Token on POST, PATCH, and DELETE with credentials include', async () => {
    setCsrfToken('csrf-xyz');
    const fetchMock = vi.fn(async () => jsonResponse({ success: true, data: { ok: true } }));
    vi.stubGlobal('fetch', fetchMock);

    await api.post('/api/orders', { instrumentId: 'i1', clientOrderId: 'tw-123' });
    await api.patch('/api/watchlists/w1', { name: 'Renamed' });
    await api.delete('/api/watchlists/w1');

    expect(fetchMock).toHaveBeenCalledTimes(3);
    for (const [, options] of fetchMock.mock.calls) {
      expect(options.credentials).toBe('include');
      expect(options.headers.get('X-CSRF-Token')).toBe('csrf-xyz');
    }
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      instrumentId: 'i1',
      clientOrderId: 'tw-123',
    });
  });

  it('preserves error code and details envelope on 4xx responses', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse(
          {
            success: false,
            error: {
              code: 'VALIDATION_ERROR',
              message: 'Validation failed',
              details: { fields: { quantity: 'Must be at least 1' } },
            },
          },
          400,
        ),
      ),
    );

    await expect(api.post('/api/orders', { quantity: 0 })).rejects.toMatchObject({
      status: 400,
      code: 'VALIDATION_ERROR',
      details: { fields: { quantity: 'Must be at least 1' } },
    });
  });
});
