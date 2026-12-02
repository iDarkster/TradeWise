import { createContext, useContext } from 'react';

/**
 * Portals must render inside an element that also carries `.tc-root` so the
 * scoped Tailwind utilities apply. MarketLayout provides this element.
 */
export const TcPortalRootContext = createContext(null);

export function useTcPortalRoot() {
  return useContext(TcPortalRootContext) ?? document.body;
}
