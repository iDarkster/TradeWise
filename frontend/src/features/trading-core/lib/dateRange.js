/** Date-input helpers shared by the orders, positions and trades filters. */

export function isoDate(date) {
  return date.toISOString().slice(0, 10);
}

export function fiveYearsAgo() {
  const date = new Date();
  date.setFullYear(date.getFullYear() - 5);
  return isoDate(date);
}

export function dateRangeError(from, to) {
  return from && to && from > to ? 'The start date must be on or before the end date.' : null;
}
