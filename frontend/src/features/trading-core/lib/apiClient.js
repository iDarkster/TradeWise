import { API_BASE_URL } from '../../../lib/constants/env.js';
import { ApiError } from '../../../lib/api/errors.js';
import { getCsrfToken } from '../../../lib/api/client.js';

/**
 * trading-core API shim.
 *
 * Reuses OLD's session cookie, CSRF token (in-memory `X-CSRF-Token`), base URL
 * and ApiError shape. OLD's `apiRequest` unwraps `{ success, data }`; the
 * market screens need `meta` as well, so this shim performs the same fetch and
 * keeps the whole envelope for `api.getEnvelope`.
 *
 * 401 handling is delegated to OLD: there is no refresh flow, the request just
 * rejects with OLD's ApiError and the protected-route guard handles it.
 */
async function request(path, { method = 'GET', body, signal } = {}) {
  const cleanBase = API_BASE_URL.replace(/\/+$/, '');
  const cleanPath = path.replace(/^\/+/, '');
  const url = path.startsWith('http')
    ? path
    : cleanBase.endsWith('/api') && cleanPath.startsWith('api/')
      ? `${cleanBase}/${cleanPath.replace(/^api\//, '')}`
      : `${cleanBase}/${cleanPath}`;

  const headers = new Headers();
  if (body !== undefined) headers.set('Content-Type', 'application/json');

  const upper = method.toUpperCase();
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(upper)) {
    const token = getCsrfToken();
    if (token) headers.set('X-CSRF-Token', token);
  }

  const response = await fetch(url, {
    method: upper,
    headers,
    credentials: 'include',
    signal,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (response.status === 204) return null;

  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const error = payload?.error;
    if (error) throw new ApiError(response.status, error);
    throw new ApiError(response.status, {
      code: 'HTTP_ERROR',
      message: response.statusText || `Request failed with status ${response.status}`,
    });
  }

  return payload;
}

export const api = {
  async get(path, options = {}) {
    const envelope = await request(path, { method: 'GET', ...options });
    return envelope && 'data' in envelope ? envelope.data : envelope;
  },
  async getEnvelope(path, options = {}) {
    const envelope = await request(path, { method: 'GET', ...options });
    return envelope && 'data' in envelope
      ? envelope
      : { success: true, data: envelope, meta: undefined };
  },
};

export { ApiError };
