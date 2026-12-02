import { describe, expect, it, vi, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router-dom';
import { AppProviders } from '../../app/providers/index.js';
import { router } from '../../app/router/index.js';
import { useAuthStore } from '../../stores/authStore.js';

function flatten(routes, prefix = '') {
  const out = [];
  for (const route of routes) {
    const path = route.path ? `${prefix}/${route.path}` : prefix;
    if (route.path) out.push(path.replace(/\/+/g, '/'));
    if (route.children) out.push(...flatten(route.children, route.path ? path : prefix));
  }
  return out;
}

afterEach(() => {
  vi.unstubAllGlobals();
  useAuthStore.setState({ user: null, status: 'idle', isAuthenticated: false, isAdmin: false });
});

describe('market routing', () => {
  it('mounts the market routes', () => {
    const paths = flatten(router.routes);
    expect(paths).toContain('/explore');
    expect(paths).toContain('/stocks');
    expect(paths).toContain('/stocks/:exchange/:symbol');
    expect(paths).toContain('/indices/:symbol');
  });

  it('redirects an unauthenticated visit to /explore to the login page', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: false,
        status: 401,
        statusText: 'Unauthorized',
        json: async () => ({
          success: false,
          error: { code: 'UNAUTHENTICATED', message: 'Not signed in' },
        }),
      })),
    );
    useAuthStore.setState({ status: 'unauthenticated', user: null, isAuthenticated: false, isAdmin: false });

    const memoryRouter = createMemoryRouter(router.routes, { initialEntries: ['/explore'] });
    render(
      <AppProviders>
        <RouterProvider router={memoryRouter} />
      </AppProviders>,
    );

    await waitFor(() => expect(memoryRouter.state.location.pathname).toBe('/login'));
    expect(await screen.findByText(/welcome back/i)).toBeInTheDocument();
  });
});
