import { describe, expect, it, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { MarketLayout } from './MarketLayout.jsx';

function envelope(data, meta = {}) {
  return Promise.resolve({
    ok: true,
    status: 200,
    statusText: 'OK',
    json: async () => ({ success: true, data, meta }),
  });
}

function renderLayout() {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url) => {
      if (String(url).includes('/api/market/indices')) {
        return envelope([], { marketState: 'closed' });
      }
      return envelope({ exchange: 'NSE', state: 'closed', isOpen: false, timezone: 'Asia/Kolkata', asOf: null });
    }),
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/explore']}>
        <Routes>
          <Route element={<MarketLayout />}>
            <Route path="/explore" element={<div>explore page</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('MarketLayout', () => {
  it('renders the tc-root scope and an in-scope portal root', () => {
    const { container } = renderLayout();
    const root = container.querySelector('.tc-root[data-trading-core]');
    expect(root).toBeInTheDocument();
    const portal = root.querySelector('#tc-portal-root');
    expect(portal).toBeInTheDocument();
    expect(portal).toHaveClass('tc-root');
  });

  it('adds the Ctrl+K listener on mount and removes it on unmount', async () => {
    const { unmount } = renderLayout();
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true });
    await waitFor(() => expect(screen.getByRole('dialog', { name: /search stocks and indices/i })).toBeInTheDocument());

    unmount();
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true });
    expect(screen.queryByRole('dialog', { name: /search stocks and indices/i })).not.toBeInTheDocument();
  });
});
