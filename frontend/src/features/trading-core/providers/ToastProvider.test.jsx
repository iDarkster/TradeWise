import { useState } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { TcPortalRootContext } from '../components/layout/TcPortalRoot.jsx';
import { ToastProvider } from './ToastProvider.jsx';
import { useToast } from './toast-context.js';

function Harness() {
  const { toast } = useToast();
  return (
    <button type="button" onClick={() => toast({ title: 'Order executed', tone: 'success' })}>
      Trigger toast
    </button>
  );
}

function ScopedRoot({ children }) {
  const [portalRoot, setPortalRoot] = useState(null);
  return (
    <div className="tc-root" data-trading-core>
      <TcPortalRootContext.Provider value={portalRoot}>
        <ToastProvider>{children}</ToastProvider>
      </TcPortalRootContext.Provider>
      <div id="tc-portal-root" className="tc-root" ref={setPortalRoot} />
    </div>
  );
}

describe('ToastProvider', () => {
  it('portals notifications inside #tc-portal-root under .tc-root and dismisses cleanly', async () => {
    const user = userEvent.setup();
    const { container } = render(
      <ScopedRoot>
        <Harness />
      </ScopedRoot>,
    );

    await user.click(screen.getByRole('button', { name: 'Trigger toast' }));

    const portal = container.querySelector('#tc-portal-root');
    expect(portal).toHaveClass('tc-root');
    expect(within(portal).getByText('Order executed')).toBeInTheDocument();

    await user.click(within(portal).getByRole('button', { name: 'Dismiss notification' }));
    expect(within(portal).queryByText('Order executed')).toBeNull();
  });
});
