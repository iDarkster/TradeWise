/**
 * Relative and IST timestamp formatting.
 */
const EM_DASH = '—';

const relative = new Intl.RelativeTimeFormat('en-IN', { numeric: 'auto' });

export const IST_DATE_TIME = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

const IST_DATE = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

function toDate(value) {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatRelativeTime(value, now = new Date()) {
  const date = toDate(value);
  if (!date) return EM_DASH;
  const current = toDate(now) ?? new Date();

  const seconds = Math.round((date.getTime() - current.getTime()) / 1000);
  const absolute = Math.abs(seconds);
  if (absolute < 45) return 'just now';

  const minutes = Math.round(seconds / 60);
  if (Math.abs(minutes) < 60) return relative.format(minutes, 'minute');

  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return relative.format(hours, 'hour');

  const days = Math.round(hours / 24);
  if (Math.abs(days) <= 30) return relative.format(days, 'day');

  return IST_DATE.format(date);
}

/** Absolute IST stamp used as the title/aria text next to a relative time. */
export function formatIstDateTime(value) {
  const date = toDate(value);
  if (!date) return EM_DASH;
  return `${IST_DATE_TIME.format(date).replace(',', '')} IST`;
}
