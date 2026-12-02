import { useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { SearchProvider } from './components/search/SearchProvider.jsx';
import { useSearchOverlay } from './components/search/search-overlay-context.js';
import { TcPortalRootContext } from './components/layout/TcPortalRoot.jsx';
import { IndexTickerStrip } from './components/market/IndexTickerStrip.jsx';
import { UnderlineTabs } from './components/ui/UnderlineTabs.jsx';
import { SearchIcon } from './components/ui/icons.jsx';
import { searchShortcutLabel } from './lib/platform.js';
import './styles/trading-core-tokens.css';
import './styles/trading-core-base.css';
import './styles/trading-core.css';

const TABS = [
  { value: 'explore', label: 'Explore' },
  { value: 'stocks', label: 'All stocks' },
];

function MarketHeader() {
  const location = useLocation();
  const navigate = useNavigate();
  const { openSearch } = useSearchOverlay();

  const value = location.pathname.startsWith('/stocks') ? 'stocks' : 'explore';

  return (
    <div className="border-b border-divider bg-surface">
      <div className="mx-auto flex max-w-container flex-col gap-2 px-4 py-2 md:flex-row md:items-center md:justify-between md:gap-6 md:px-6 md:py-0">
        <UnderlineTabs
          items={TABS}
          value={value}
          ariaLabel="Market sections"
          onChange={(next) => navigate(next === 'stocks' ? '/stocks' : '/explore')}
          className="border-b-0 md:flex-1"
        />
        <button
          type="button"
          onClick={openSearch}
          className="inline-flex h-10 items-center gap-2 rounded-sm border border-default bg-surface px-3 text-body-s text-secondary transition-colors hover:bg-hover hover:text-primary md:w-64"
        >
          <SearchIcon className="h-4 w-4" />
          <span className="flex-1 text-left">Search stocks and indices</span>
          <kbd className="hidden rounded-xs border border-default px-1.5 py-0.5 text-caption text-muted md:inline">
            {searchShortcutLabel()}
          </kbd>
        </button>
      </div>
    </div>
  );
}

export function MarketLayout() {
  const [portalRoot, setPortalRoot] = useState(null);

  return (
    <div className="tc-root bg-page font-sans text-body text-primary" data-trading-core>
      <TcPortalRootContext.Provider value={portalRoot}>
        <SearchProvider>
          <MarketHeader />
          <IndexTickerStrip />
          <main className="mx-auto w-full max-w-container px-4 py-6 md:px-6 md:py-8">
            <Outlet />
          </main>
          <div ref={setPortalRoot} id="tc-portal-root" className="tc-root" />
        </SearchProvider>
      </TcPortalRootContext.Provider>
    </div>
  );
}

export default MarketLayout;
