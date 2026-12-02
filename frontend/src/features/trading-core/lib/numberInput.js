/**
 * Input sanitisers for the numeric trade fields. They run on every change, so
 * typing and pasting are filtered identically.
 */
export const MAX_QUANTITY = 1_000_000;

/** Digits only, 1..1,000,000. */
export function sanitiseQuantity(raw) {
  const digits = String(raw ?? '')
    .replace(/\D/g, '')
    .slice(0, 7);
  if (!digits) return '';
  const numeric = Number(digits);
  if (!Number.isFinite(numeric)) return '';
  return numeric > MAX_QUANTITY ? String(MAX_QUANTITY) : digits;
}

/** Digits plus at most one dot and four decimal places, 14 integer digits max. */
export function sanitisePrice(raw) {
  let text = String(raw ?? '').replace(/[^\d.]/g, '');
  const dot = text.indexOf('.');
  if (dot !== -1) {
    text = `${text.slice(0, dot)}.${text.slice(dot + 1).replace(/\./g, '')}`;
  }
  const [whole = '', fraction] = text.split('.');
  const safeWhole = whole.slice(0, 14);
  if (fraction === undefined) return safeWhole;
  return `${safeWhole}.${fraction.slice(0, 4)}`;
}
