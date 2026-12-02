/**
 * Time-zone bridge for lightweight-charts.
 *
 * The library always treats numbers as UTC timestamps and strings as plain
 * business days. TradeWise displays an Indian exchange, so:
 *  - intraday ranges (1D, 1W) send epoch seconds shifted by +05:30. The library
 *    then renders "UTC" hours that are really IST wall-clock hours.
 *  - daily or coarser ranges send 'YYYY-MM-DD' strings derived from the IST
 *    calendar day, so no instant ever lands on the wrong date.
 */

export const IST_OFFSET_SECONDS = 5.5 * 60 * 60;

const INTRADAY_RANGES = new Set(['1D', '1W']);

const IST_DAY_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const IST_TIME_FORMATTER = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function isIntradayRange(range) {
  return INTRADAY_RANGES.has(range);
}

/** IST calendar day as YYYY-MM-DD. */
export function istDayKey(date) {
  return IST_DAY_FORMATTER.format(date);
}

/**
 * lightweight-charts may hand back a BusinessDay object ({year, month, day})
 * instead of the string that was supplied, so normalise before formatting.
 */
export function normalizeChartTime(time) {
  if (time && typeof time === 'object') {
    const pad = (value) => String(value).padStart(2, '0');
    return `${time.year}-${pad(time.month)}-${pad(time.day)}`;
  }
  return time;
}

/** Converts an ISO timestamp into the value lightweight-charts expects. */
export function toChartTime(iso, range) {
  const date = iso instanceof Date ? iso : new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  if (isIntradayRange(range)) {
    return Math.floor(date.getTime() / 1000) + IST_OFFSET_SECONDS;
  }
  return istDayKey(date);
}

/** Legend text: "09:15" intraday, "20 Nov 2026" daily. */
export function formatChartTime(rawTime, range) {
  const time = normalizeChartTime(rawTime);
  if (time === null || time === undefined) return '';

  if (isIntradayRange(range)) {
    const date = new Date(Number(time) * 1000);
    return `${String(date.getUTCHours()).padStart(2, '0')}:${String(date.getUTCMinutes()).padStart(2, '0')}`;
  }

  const [year, month, day] = String(time).split('-').map(Number);
  if (!year || !month || !day) return String(time);
  return `${String(day).padStart(2, '0')} ${MONTHS[month - 1]} ${year}`;
}

/** Axis tick text. Coarse ranges show the month so years stay unambiguous. */
export function formatChartTick(rawTime, range) {
  const time = normalizeChartTime(rawTime);
  if (time === null || time === undefined) return '';

  if (isIntradayRange(range)) {
    const date = new Date(Number(time) * 1000);
    return `${String(date.getUTCHours()).padStart(2, '0')}:${String(date.getUTCMinutes()).padStart(2, '0')}`;
  }

  const [year, month, day] = String(time).split('-').map(Number);
  if (!year || !month || !day) return String(time);
  if (range === '3Y' || range === '5Y' || range === 'ALL') {
    return `${MONTHS[month - 1]} ${String(year).slice(2)}`;
  }
  return `${String(day).padStart(2, '0')} ${MONTHS[month - 1]}`;
}

/** "As of 15:30 IST" style clock used inside the legend. */
export function formatIstClock(iso) {
  const date = iso instanceof Date ? iso : new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return IST_TIME_FORMATTER.format(date);
}
