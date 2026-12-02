/**
 * Canonical watchlist-name normalisation.
 *
 * The API stores the normalised value (the database CHECK also requires the
 * name to equal its trimmed form). Control characters are stripped rather than
 * turned into words so a pasted name cannot smuggle invisible content into a
 * unique constraint.
 */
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

export const WATCHLIST_NAME_MAX_LENGTH = 40;
