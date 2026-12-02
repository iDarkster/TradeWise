/**
 * Returns a safe http(s) URL for display, or null. `javascript:`, `data:` and
 * malformed values are rejected so a provider-supplied string can never become
 * an executable link.
 */
export function safeWebsiteUrl(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;

  try {
    const url = new URL(trimmed.startsWith('//') ? `https:${trimmed}` : trimmed);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    if (!url.hostname) return null;
    return url.toString();
  } catch {
    return null;
  }
}
