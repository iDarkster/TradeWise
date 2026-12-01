import { env } from '../../config/tradingConfig.js';

const IST_FORMATTER = new Intl.DateTimeFormat('en-GB', {
  timeZone: env.MARKET_TIMEZONE,
  weekday: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

const OPEN_MINUTES = 9 * 60 + 15; // 09:15 IST
const CLOSE_MINUTES = 15 * 60 + 30; // 15:30 IST
const PRE_OPEN_MINUTES = 9 * 60; // 09:00 IST
const PROVIDER_STATE_MAX_AGE_MS = 10 * 60 * 1000;

function istParts(at) {
  const parts = IST_FORMATTER.formatToParts(at);
  const lookup = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const hour = Number(lookup.hour);
  const minute = Number(lookup.minute);
  return {
    weekday: lookup.weekday,
    minutes: (Number.isFinite(hour) ? hour : 0) * 60 + (Number.isFinite(minute) ? minute : 0),
  };
}

/** Time-based NSE session state (does not know about exchange holidays). */
export function scheduleState(at = new Date()) {
  const { weekday, minutes } = istParts(at);
  if (weekday === 'Sat' || weekday === 'Sun') return 'closed';
  if (minutes >= OPEN_MINUTES && minutes < CLOSE_MINUTES) return 'open';
  if (minutes >= PRE_OPEN_MINUTES && minutes < OPEN_MINUTES) return 'pre';
  return 'closed';
}

/**
 * Test seam: the trading suites must be able to pin the session state so a run
 * at 02:00 IST and a run at 11:00 IST assert the same rules. Only available
 * when NODE_ENV=test; production code can never set it.
 */
let statusOverride = null;

export function setMarketStatusOverride(state = null) {
  if (!env.isTest) {
    throw new Error('setMarketStatusOverride is only available in tests');
  }
  if (state !== null && !['open', 'closed', 'pre'].includes(state)) {
    throw new Error(`Unknown market state override: ${state}`);
  }
  statusOverride = state;
}

/**
 * Current NSE market status. A fresh provider-reported state (typically from
 * the NIFTY 50 quote) wins over the schedule so exchange holidays are honoured.
 *
 * @param {{ now?: Date, providerQuote?: { marketState?: string, providerTime?: Date|string }|null }} [options]
 */
export function getMarketStatus({ now = new Date(), providerQuote = null } = {}) {
  if (statusOverride) {
    return {
      exchange: 'NSE',
      state: statusOverride,
      isOpen: statusOverride === 'open',
      timezone: env.MARKET_TIMEZONE,
      asOf: now.toISOString(),
      source: 'test-override',
    };
  }

  const scheduled = scheduleState(now);
  let state = scheduled;
  let source = 'schedule';

  const providerTime = providerQuote?.providerTime ? new Date(providerQuote.providerTime) : null;
  const providerState = providerQuote?.marketState;
  const providerFresh =
    providerTime &&
    !Number.isNaN(providerTime.getTime()) &&
    Math.abs(now.getTime() - providerTime.getTime()) <= PROVIDER_STATE_MAX_AGE_MS;

  if (providerFresh && providerState && providerState !== 'unknown') {
    state = providerState;
    source = 'provider';
  }

  return {
    exchange: 'NSE',
    state,
    isOpen: state === 'open',
    timezone: env.MARKET_TIMEZONE,
    asOf: now.toISOString(),
    source,
  };
}
