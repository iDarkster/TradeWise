import { useTheme as useOldTheme } from '../../../hooks/useTheme.js';

/**
 * Theme adapter. OLD toggles `data-theme` on <html> and uses the
 * `tradewise_theme` localStorage key, so the ported chart hook's
 * MutationObserver on `data-theme` already matches OLD's mechanism.
 */
export function useTheme() {
  const { theme } = useOldTheme();
  return { theme: theme === 'dark' ? 'dark' : 'light' };
}

/** Observe OLD's real mechanism (the `data-theme` attribute on <html>). */
export function subscribeToTheme(callback) {
  if (typeof MutationObserver === 'undefined') return () => {};
  const observer = new MutationObserver(() => callback());
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme'],
  });
  return () => observer.disconnect();
}
