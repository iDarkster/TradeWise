import { useRef, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { cn } from './lib/cn.js';
import { activeNavIdForPath, TRADING_CORE_NAV } from './config/tradingCoreNav.js';
import { useModules } from './hooks/useModules.js';
import { ToastProvider } from './providers/ToastProvider.jsx';
import { ValueVisibilityProvider } from './providers/ValueVisibilityProvider.jsx';
import { SearchProvider } from './components/search/SearchProvider.jsx';
import { useSearchOverlay } from './components/search/search-overlay-context.js';
import { TcPortalRootContext } from './components/layout/TcPortalRoot.jsx';
import { IndexTickerStrip } from './components/market/IndexTickerStrip.jsx';
import { BalanceChip } from './components/market/BalanceChip.jsx';
import { SearchIcon } from './components/ui/icons.jsx';
import { searchShortcutLabel } from './lib/platform.js';
import './styles/trading-core-tokens.css';
import './styles/trading-core-base.css';
import './styles/trading-core.css';

function MarketHeader() {
  const location = useLocation();
  const navigate = useNavigate();
  const { openSearch } = useSearchOverlay();
  const { hasModule } = useModules();
  const tabRefs = useRef([]);

  const visibleTabs = TRADING_CORE_NAV.filter((tab) => hasModule(tab.module));
  const activeId = activeNavIdForPath(location.pathname);

  const handleKeyDown = (event) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    if (visibleTabs.length === 0) return;
    event.preventDefault();
    const currentIndex = Math.max(
      0,
      visibleTabs.findIndex((tab) => tab.id === activeId),
    );
    let nextIndex = currentIndex;
    if (event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % visibleTabs.length;
    else if (event.key === 'ArrowLeft')
      nextIndex = (currentIndex - 1 + visibleTabs.length) % visibleTabs.length;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = visibleTabs.length - 1;

    const next = visibleTabs[nextIndex];
    if (next) {
      tabRefs.current[nextIndex]?.focus();
      navigate(next.to);
    }
  };

  return (
    <div className="border-b border-divider bg-surface">
      <div className="mx-auto flex max-w-container flex-col gap-2 px-4 py-2 md:flex-row md:items-center md:justify-between md:gap-4 md:px-6 md:py-0">
        <div className="relative min-w-0 flex-1">
          <div
            role="tablist"
            aria-label="Market sections"
            onKeyDown={handleKeyDown}
            className="flex items-center gap-3.5 overflow-x-auto pr-6 md:pr-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {visibleTabs.map((tab, index) => {
              const selected = tab.id === activeId;
              return (
                <Link
                  key={tab.id}
                  ref={(el) => {
                    tabRefs.current[index] = el;
                  }}
                  to={tab.to}
                  role="tab"
                  aria-selected={selected}
                  aria-current={selected ? 'page' : undefined}
                  tabIndex={selected ? 0 : -1}
                  className={cn(
                    '-mb-px shrink-0 whitespace-nowrap border-b-[3px] pb-3 pt-2.5 text-body font-medium transition-colors',
                    selected
                      ? 'border-brand text-primary'
                      : 'border-transparent text-secondary hover:text-primary',
                  )}
                >
                  {tab.label}
                </Link>
              );
            })}
          </div>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 w-6 bg-gradient-to-l from-surface to-transparent md:hidden"
          />
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <BalanceChip />
          <button
            type="button"
            onClick={openSearch}
            className="inline-flex h-10 min-w-0 flex-1 items-center gap-2 rounded-sm border border-default bg-surface px-3 text-body-s text-secondary transition-colors hover:bg-hover hover:text-primary md:w-52 md:flex-initial lg:w-56"
          >
            <SearchIcon className="h-4 w-4 shrink-0" />
            <span className="flex-1 truncate text-left">Search stocks and indices</span>
            <kbd className="hidden rounded-xs border border-default px-1.5 py-0.5 text-caption text-muted md:inline">
              {searchShortcutLabel()}
            </kbd>
          </button>
        </div>
      </div>
    </div>
  );
}

export function MarketLayout() {
  const [portalRoot, setPortalRoot] = useState(null);

  return (
    <div className="tc-root bg-page font-sans text-body text-primary" data-trading-core>
      <TcPortalRootContext.Provider value={portalRoot}>
        <ValueVisibilityProvider>
          <ToastProvider>
            <SearchProvider>
              <MarketHeader />
              <IndexTickerStrip />
              <main className="mx-auto w-full max-w-container px-4 py-6 md:px-6 md:py-8">
                <Outlet />
              </main>
              <div ref={setPortalRoot} id="tc-portal-root" className="tc-root" />
            </SearchProvider>
          </ToastProvider>
        </ValueVisibilityProvider>
      </TcPortalRootContext.Provider>
    </div>
  );
}

export default MarketLayout;
