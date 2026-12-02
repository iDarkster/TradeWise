/**
 * Watchlist-name rules mirrored from the server:
 * strip control characters, collapse whitespace, trim, then 1-40 characters.
 * The same function validates inline input, so the UI never submits a name the
 * API would reject.
 */
export const WATCHLIST_NAME_MAX_LENGTH = 40;

const isControl = (code) => code <= 0x1f || (code >= 0x7f && code <= 0x9f);

export function stripControlCharacters(value) {
  let output = '';
  for (const character of String(value)) {
    output += isControl(character.codePointAt(0)) ? ' ' : character;
  }
  return output;
}

export function normalizeWatchlistName(value) {
  if (typeof value !== 'string') return '';
  return stripControlCharacters(value).replace(/\s+/g, ' ').trim();
}

export function validateWatchlistName(value) {
  const name = normalizeWatchlistName(value);
  if (!name) return 'Enter a watchlist name';
  if (name.length > WATCHLIST_NAME_MAX_LENGTH) {
    return `Use ${WATCHLIST_NAME_MAX_LENGTH} characters or fewer`;
  }
  return null;
}
