import { API_BASE_URL } from '../../../lib/constants/env.js';
import { ApiError } from '../../../lib/api/errors.js';
import { getCsrfToken } from '../../../lib/api/client.js';

/**
 * trading-core API shim.
 *
 * Reuses OLD's session cookie, CSRF token (in-memory `X-CSRF-Token`), base URL
 * and ApiError shape. Supports JSON envelopes (`api.get`, `api.getEnvelope`,
 * `api.post`, `api.put`, `api.patch`, `api.delete`) and binary downloads
 * (`api.getBlob`, `downloadBlob`).
 *
 * 401 handling is delegated to OLD: there is no refresh flow; protected routes
 * handle session expiry when requests reject with ApiError(401).
 */
function resolveUrl(path) {
  const cleanBase = API_BASE_URL.replace(/\/+$/, '');
  const cleanPath = path.replace(/^\/+/, '');
  return path.startsWith('http')
    ? path
    : cleanBase.endsWith('/api') && cleanPath.startsWith('api/')
      ? `${cleanBase}/${cleanPath.replace(/^api\//, '')}`
      : `${cleanBase}/${cleanPath}`;
}

async function parseErrorResponse(response) {
  let payload = null;
  try {
    payload = await response.json();
  } catch {
    try {
      const text = await response.text();
      payload = text ? JSON.parse(text) : null;
    } catch {
      payload = null;
    }
  }
  const error = payload?.error;
  if (error) return new ApiError(response.status, error);
  return new ApiError(response.status, {
    code: 'HTTP_ERROR',
    message: response.statusText || `Request failed with status ${response.status}`,
  });
}

async function request(path, { method = 'GET', body, signal } = {}) {
  const url = resolveUrl(path);

  const headers = new Headers({ Accept: 'application/json' });
  if (body !== undefined) headers.set('Content-Type', 'application/json');

  const upper = method.toUpperCase();
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(upper)) {
    const token = getCsrfToken();
    if (token) headers.set('X-CSRF-Token', token);
  }

  let response;
  try {
    response = await fetch(url, {
      method: upper,
      headers,
      credentials: 'include',
      signal,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (error) {
    if (error?.name === 'AbortError') throw error;
    throw new ApiError(0, {
      code: 'NETWORK_ERROR',
      message: 'Could not reach the server. Check that the API is running.',
    });
  }

  if (response.status === 204) return null;

  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok || payload?.success === false) {
    const error = payload?.error;
    if (error) throw new ApiError(response.status, error);
    throw new ApiError(response.status, {
      code: 'HTTP_ERROR',
      message: response.statusText || `Request failed with status ${response.status}`,
    });
  }

  return payload;
}

/** Parses a Content-Disposition attachment filename (quoted or bare). */
export function filenameFromDisposition(header = '') {
  if (!header) return null;
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(header);
  if (encoded) {
    try {
      return decodeURIComponent(encoded[1].trim());
    } catch {
      return encoded[1].trim();
    }
  }
  const quoted = /filename="([^"]+)"/i.exec(header);
  if (quoted) return quoted[1];
  const bare = /filename=([^;]+)/i.exec(header);
  return bare ? bare[1].trim() : null;
}

/** GET-only binary/CSV download with credentials and no CSRF header. */
async function getBlob(path, { signal } = {}) {
  const url = resolveUrl(path);

  let response;
  try {
    response = await fetch(url, {
      method: 'GET',
      credentials: 'include',
      signal,
      headers: { Accept: 'text/csv, application/json' },
    });
  } catch (error) {
    if (error?.name === 'AbortError') throw error;
    throw new ApiError(0, {
      code: 'NETWORK_ERROR',
      message: 'Could not reach the server. Check that the API is running.',
    });
  }

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  const blob = await response.blob();
  return {
    blob,
    filename: filenameFromDisposition(response.headers?.get?.('Content-Disposition') ?? ''),
    truncated: response.headers?.get?.('X-Export-Truncated') === 'true',
  };
}

/** Saves a downloaded blob through a temporary object URL. */
export function downloadBlob(blob, filename) {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return;
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename || 'download';
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

function unwrapData(envelope) {
  return envelope && typeof envelope === 'object' && 'data' in envelope ? envelope.data : envelope;
}

export const api = {
  request: async (path, options = {}) => unwrapData(await request(path, options)),
  get: async (path, options = {}) => unwrapData(await request(path, { method: 'GET', ...options })),
  getEnvelope: async (path, options = {}) => {
    const envelope = await request(path, { method: 'GET', ...options });
    return envelope && typeof envelope === 'object' && 'data' in envelope
      ? { data: envelope.data, meta: envelope.meta ?? null }
      : { data: envelope, meta: null };
  },
  post: async (path, body, options = {}) =>
    unwrapData(await request(path, { method: 'POST', body, ...options })),
  put: async (path, body, options = {}) =>
    unwrapData(await request(path, { method: 'PUT', body, ...options })),
  patch: async (path, body, options = {}) =>
    unwrapData(await request(path, { method: 'PATCH', body, ...options })),
  delete: async (path, options = {}) =>
    unwrapData(await request(path, { method: 'DELETE', ...options })),
  getBlob,
};

export { ApiError };
