import { createContext, useContext } from 'react';

/** Per-user localStorage key for the hide-values preference (non-sensitive). */
export function valueVisibilityKey(userId) {
  return `tradewise-hide-values:${userId ?? 'guest'}`;
}

export const ValueVisibilityContext = createContext({
  hidden: false,
  toggle: () => {},
  setHidden: () => {},
});

export function useValueVisibility() {
  return useContext(ValueVisibilityContext);
}
