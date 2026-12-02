/**
 * Human holding period: "Today", "1 day" or "3 days".
 * `days` is the server's 1dp holdingDays (or null).
 */
export function formatHoldingPeriod(days) {
  if (days === null || days === undefined || days === '') return '—';
  const numeric = Number(days);
  if (!Number.isFinite(numeric) || numeric < 0) return '—';
  if (numeric < 0.95) return 'Today';
  const rounded = Math.round(numeric);
  return rounded === 1 ? '1 day' : `${rounded} days`;
}
