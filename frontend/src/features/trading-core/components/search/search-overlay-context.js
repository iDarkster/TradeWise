import { createContext, useContext } from 'react';

export const SearchOverlayContext = createContext(null);

/** Access the global search overlay's open/close actions. */
export function useSearchOverlay() {
  const context = useContext(SearchOverlayContext);
  if (!context) throw new Error('useSearchOverlay must be used inside <SearchProvider>');
  return context;
}
