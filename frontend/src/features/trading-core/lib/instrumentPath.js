/**
 * Route for an instrument row or search result. Symbols are URL-encoded so
 * values like "M&M" survive the trip.
 */
export function instrumentPath(item) {
  if (item.instrumentType === 'index') return `/indices/${encodeURIComponent(item.symbol)}`;
  return `/stocks/${encodeURIComponent(item.exchange ?? 'NSE')}/${encodeURIComponent(item.symbol)}`;
}

export const pathForInstrument = instrumentPath;
