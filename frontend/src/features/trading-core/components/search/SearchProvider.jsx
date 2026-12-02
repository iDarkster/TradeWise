import { useCallback, useEffect, useMemo, useState } from 'react';
import { POPOVER_OPEN_EVENT } from '../ui/Popover.jsx';
import { GlobalSearch } from './GlobalSearch.jsx';
import { SearchOverlayContext } from './search-overlay-context.js';

/** Owns the global search overlay and the Ctrl/⌘+K shortcut for every route. */
export function SearchProvider({ children }) {
  const [open, setOpen] = useState(false);

  const openSearch = useCallback(() => {
    // Close any open popover so only one overlay is on screen.
    window.dispatchEvent(new CustomEvent(POPOVER_OPEN_EVENT, { detail: 'global-search' }));
    setOpen(true);
  }, []);

  const closeSearch = useCallback(() => setOpen(false), []);

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key?.toLowerCase() !== 'k') return;
      if (!event.metaKey && !event.ctrlKey) return;
      event.preventDefault();
      setOpen(true);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  const value = useMemo(() => ({ open, openSearch, closeSearch }), [open, openSearch, closeSearch]);

  return (
    <SearchOverlayContext.Provider value={value}>
      {children}
      <GlobalSearch open={open} onClose={closeSearch} />
    </SearchOverlayContext.Provider>
  );
}
