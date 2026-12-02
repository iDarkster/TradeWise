import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import { useAuthStore } from '../../../stores/authStore.js';
import { ToastProvider } from '../providers/ToastProvider.jsx';
import { ValueVisibilityProvider } from '../providers/ValueVisibilityProvider.jsx';

export const stubUser = {
  id: '11111111-1111-4111-8111-111111111111',
  fullName: 'Test Learner',
  email: 'learner@example.com',
  role: 'USER',
};

export const stubAuth = {
  user: stubUser,
  status: 'authenticated',
  isAuthenticated: true,
};

export function jsonResponse(body, { status = 200 } = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status >= 200 && status < 300 ? 'OK' : 'Error',
    headers: new Headers({ 'Content-Type': 'application/json' }),
    json: async () => body,
    text: async () => JSON.stringify(body),
  };
}

export function envelope(data, meta) {
  return jsonResponse({ success: true, data, ...(meta ? { meta } : {}) });
}

export function errorEnvelope(message = 'Something went wrong', code = 'REQUEST_FAILED') {
  return jsonResponse({ success: false, error: { message, code } }, { status: 500 });
}

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0, refetchInterval: false },
    },
  });
}

export function renderWithProviders(ui, { route = '/', auth = stubAuth } = {}) {
  const user = auth?.user ?? null;
  useAuthStore.setState({
    user,
    status: user ? 'authenticated' : 'unauthenticated',
    isAuthenticated: Boolean(user),
    isAdmin: user?.role === 'ADMIN',
  });

  const queryClient = createQueryClient();
  return render(
    <div className="tc-root" data-trading-core>
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <ValueVisibilityProvider>
            <MemoryRouter
              initialEntries={[route]}
              future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
            >
              {ui}
            </MemoryRouter>
          </ValueVisibilityProvider>
        </ToastProvider>
      </QueryClientProvider>
    </div>,
  );
}

/** Minimal IntersectionObserver stand-in with a manual trigger. */
export class MockIntersectionObserver {
  static instances = [];

  constructor(callback) {
    this.callback = callback;
    this.observe = vi.fn();
    this.unobserve = vi.fn();
    this.disconnect = vi.fn();
    MockIntersectionObserver.instances.push(this);
  }

  trigger(isIntersecting = true) {
    this.callback([{ isIntersecting }]);
  }
}
