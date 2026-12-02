import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setCsrfToken } from '../../../lib/api/client.js';
import { api, downloadBlob, filenameFromDisposition } from './apiClient.js';

function blobResponse({ filename = 'tradewise-trades-2026-11-23.csv', truncated = false } = {}) {
  return {
    ok: true,
    status: 200,
    blob: async () => new Blob(['trade_id\r\n1\r\n'], { type: 'text/csv' }),
    headers: {
      get(name) {
        if (name === 'Content-Disposition') return `attachment; filename="${filename}"`;
        if (name === 'X-Export-Truncated') return truncated ? 'true' : null;
        return null;
      },
    },
  };
}

function errorResponse(status, payload) {
  return {
    ok: false,
    status,
    json: async () => payload,
    text: async () => JSON.stringify(payload),
    headers: { get: () => null },
  };
}

describe('apiClient.getBlob', () => {
  beforeEach(() => {
    setCsrfToken(null);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    setCsrfToken(null);
  });

  it('parses attachment filenames (quoted, bare and encoded)', () => {
    expect(filenameFromDisposition('attachment; filename="a.csv"')).toBe('a.csv');
    expect(filenameFromDisposition('attachment; filename=b.csv')).toBe('b.csv');
    expect(filenameFromDisposition("attachment; filename*=UTF-8''trades%20one.csv")).toBe(
      'trades one.csv',
    );
    expect(filenameFromDisposition('')).toBeNull();
  });

  it('includes credentials without CSRF header on GET and parses X-Export-Truncated', async () => {
    setCsrfToken('csrf-secret');
    const fetchMock = vi.fn(async () => blobResponse({ truncated: true }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await api.getBlob('/api/trades/export');

    expect(result.blob).toBeInstanceOf(Blob);
    expect(result.filename).toBe('tradewise-trades-2026-11-23.csv');
    expect(result.truncated).toBe(true);
    const [, options] = fetchMock.mock.calls[0];
    expect(options.credentials).toBe('include');
    expect(new Headers(options.headers).get('X-CSRF-Token')).toBeNull();
  });

  it('surfaces the JSON error envelope for a failed download', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        errorResponse(429, {
          success: false,
          error: { code: 'RATE_LIMITED', message: 'Too many requests.' },
        }),
      ),
    );

    await expect(api.getBlob('/api/trades/export')).rejects.toMatchObject({
      status: 429,
      code: 'RATE_LIMITED',
      message: 'Too many requests.',
    });
  });

  it('downloads through a temporary object URL and revokes it', async () => {
    const createObjectURL = vi.fn(() => 'blob:trade');
    const revokeObjectURL = vi.fn();
    vi.stubGlobal('URL', { createObjectURL, revokeObjectURL });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    downloadBlob(new Blob(['x']), 'trades.csv');

    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(click).toHaveBeenCalledTimes(1);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:trade');
  });
});
