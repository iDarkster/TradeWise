/** Presentation helpers for the wallet ledger (no money math here). */

export const TRANSACTION_ENTRY_LABELS = {
  INITIAL_CREDIT: 'Initial virtual funds',
  ADMIN_CREDIT: 'Funds added by admin',
  ADMIN_DEBIT: 'Funds removed by admin',
  ORDER_RESERVE: 'Reserved for order',
  ORDER_RELEASE: 'Released from order',
  BUY_SETTLEMENT: 'Stock purchase',
  SELL_SETTLEMENT: 'Stock sale',
};

/** Filter chips map to server-side entry-type groups. */
export const TRANSACTION_FILTERS = [
  { id: 'all', label: 'All', types: null },
  { id: 'added', label: 'Funds added', types: ['INITIAL_CREDIT', 'ADMIN_CREDIT'] },
  { id: 'removed', label: 'Funds removed', types: ['ADMIN_DEBIT'] },
  {
    id: 'orders',
    label: 'Orders',
    types: ['ORDER_RESERVE', 'ORDER_RELEASE', 'BUY_SETTLEMENT', 'SELL_SETTLEMENT'],
  },
];

export function filterById(id) {
  return TRANSACTION_FILTERS.find((filter) => filter.id === id) ?? TRANSACTION_FILTERS[0];
}

/** Comma-separated `types` query value, or undefined for "All". */
export function typesParamForFilter(id) {
  const { types } = filterById(id);
  return types ? types.join(',') : undefined;
}

export function entryLabel(entryType) {
  return TRANSACTION_ENTRY_LABELS[entryType] ?? entryType;
}

export function isZeroMoney(value) {
  if (value === null || value === undefined || value === '') return true;
  const numeric = Number(value);
  return Number.isFinite(numeric) && numeric === 0;
}

const IST_DATE_TIME = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata',
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

/** "21 Nov 2026, 15:30" in IST; falls back to an em dash for bad input. */
export function formatDateTimeIST(value) {
  if (!value) return '—';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return IST_DATE_TIME.format(date);
}
