import { vi } from 'vitest';
import { envelope, jsonResponse } from './utils.jsx';

export function ok(data, meta) {
  return envelope(data, meta);
}

export function fail(message, code, status = 500) {
  return jsonResponse({ success: false, error: { message, code } }, { status });
}

/**
 * Stubs fetch with an ordered route table. Records every request so tests can
 * assert request counts, query strings and idempotency keys.
 *
 * route: { match: string | RegExp, method?: 'GET'|'POST', respond: data|fn }
 */
export function installApi(routes = []) {
  const calls = [];

  const fetchMock = vi.fn((url, options = {}) => {
    const target = String(url);
    const method = (options.method ?? 'GET').toUpperCase();
    let body;
    if (options.body) {
      try {
        body = JSON.parse(options.body);
      } catch {
        body = options.body;
      }
    }
    calls.push({ url: target, method, body, headers: options.headers });

    for (const route of routes) {
      const matches =
        typeof route.match === 'string' ? target.includes(route.match) : route.match.test(target);
      if (!matches) continue;
      if (route.method && route.method !== method) continue;
      const response =
        typeof route.respond === 'function'
          ? route.respond({ url: target, method, body, calls })
          : route.respond;
      return Promise.resolve(response);
    }

    return Promise.resolve(fail(`Unmocked request: ${method} ${target}`, 'NOT_MOCKED', 404));
  });

  vi.stubGlobal('fetch', fetchMock);

  return {
    calls,
    callsTo(fragment, method) {
      return calls.filter(
        (call) => call.url.includes(fragment) && (!method || call.method === method.toUpperCase()),
      );
    },
    fetchMock,
  };
}

/** matchMedia stub so a component can be rendered at a given breakpoint. */
export function installMatchMedia(overrides = {}) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query) => ({
      matches: Boolean(overrides[query]),
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    })),
  );
}
