import { ANALYTICS_TIMEZONE } from '../../config/analytics.js';

/** YYYY-MM-DD in the analytics timezone (Asia/Kolkata). */
export function istDate(value = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: ANALYTICS_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(value);
}

export function todayIST(now = new Date()) {
  return istDate(now);
}

export function addDays(dateString, days) {
  const [year, month, day] = dateString.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return date.toISOString().slice(0, 10);
}

export function yesterdayIST(now = new Date()) {
  return addDays(todayIST(now), -1);
}

/** Whole days from `from` to `to` (inclusive). */
export function daysBetween(from, to) {
  if (!from || !to) return 0;
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);
  return Math.floor((end - start) / 86_400_000) + 1;
}

export function maxDate(a, b) {
  if (!a) return b;
  if (!b) return a;
  return a >= b ? a : b;
}

export function minDate(a, b) {
  if (!a) return b;
  if (!b) return a;
  return a <= b ? a : b;
}

/** Monday of the week containing the date (ISO week). */
export function startOfWeek(dateString) {
  const date = new Date(`${dateString}T00:00:00Z`);
  const weekday = (date.getUTCDay() + 6) % 7;
  return addDays(dateString, -weekday);
}

export function startOfMonth(dateString) {
  return `${dateString.slice(0, 7)}-01`;
}

export function addMonths(dateString, months) {
  const [year, month] = dateString.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1 + months, 1));
  return date.toISOString().slice(0, 10);
}

/**
 * Bucket boundaries used by the charts. Weeks start Monday, months on the 1st,
 * and every date is an IST calendar date.
 */
export function bucketDates(from, to, granularity) {
  const dates = [];
  if (granularity === 'month') {
    let cursor = startOfMonth(from);
    while (cursor <= to) {
      dates.push(cursor);
      cursor = addMonths(cursor, 1);
    }
    return dates;
  }

  const step = granularity === 'week' ? 7 : 1;
  let cursor = granularity === 'week' ? startOfWeek(from) : from;
  while (cursor <= to) {
    dates.push(cursor);
    cursor = addDays(cursor, step);
  }
  return dates;
}
