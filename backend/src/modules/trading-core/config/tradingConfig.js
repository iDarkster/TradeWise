/**
 * Module configuration for the trading-core module.
 *
 * The host application (OLD) owns the process environment and validates its own
 * variables in `src/config/env.ts`. This module therefore reads ONLY the
 * variables it owns, applies the defaults the standalone server used, validates
 * them and throws a single actionable error at startup. It never calls
 * `process.exit` and never touches the host's secrets.
 *
 * Empty strings are treated as "unset" (editors and shells commonly export an
 * empty value), matching the behaviour of the source project.
 */

/** Every variable this module owns, with the source project's defaults. */
const DEFAULTS = {
  MARKET_DATA_PROVIDER: 'yahoo',
  MARKET_TIMEZONE: 'Asia/Kolkata',
  QUOTE_FRESH_SECONDS_OPEN: 30,
  QUOTE_FRESH_SECONDS_CLOSED: 900,
  QUOTE_STALE_AFTER_SECONDS: 120,
  CHART_CACHE_SECONDS_INTRADAY: 60,
  CHART_CACHE_SECONDS_DAILY: 3600,
  PROVIDER_TIMEOUT_MS: 8000,
  PROVIDER_MAX_CONCURRENCY: 3,
  TRADING_DB_POOL_MAX: 10,
  OUTBOX_RETENTION_DAYS: 30,
  OUTBOX_UNPROCESSED_RETENTION_DAYS: 90,
  ENABLE_SCHEDULER: false,
};

/** Integer variables and their accepted range. */
const INTEGER_RANGES = {
  QUOTE_FRESH_SECONDS_OPEN: [1, 86_400],
  QUOTE_FRESH_SECONDS_CLOSED: [1, 86_400],
  QUOTE_STALE_AFTER_SECONDS: [1, 86_400],
  CHART_CACHE_SECONDS_INTRADAY: [1, 86_400],
  CHART_CACHE_SECONDS_DAILY: [1, 604_800],
  PROVIDER_TIMEOUT_MS: [500, 60_000],
  PROVIDER_MAX_CONCURRENCY: [1, 20],
  TRADING_DB_POOL_MAX: [1, 50],
  OUTBOX_RETENTION_DAYS: [1, 3650],
  OUTBOX_UNPROCESSED_RETENTION_DAYS: [1, 3650],
};

const PROVIDERS = ['yahoo', 'mock'];

/**
 * OLD already shipped `MARKET_DATA_PROVIDER` in its `.env` with the value
 * `fixture` (a provider implementation that was never written; see the empty
 * `providers/fixture` directory). The module's deterministic provider IS a
 * fixture, so the value is accepted as an alias instead of breaking the host's
 * existing configuration. Reported in docs/trading-core/SERVER.md.
 */
const PROVIDER_ALIASES = { fixture: 'mock' };

/** Thrown by `loadTradingConfig`; the facade turns it into a startup failure. */
export class TradingConfigurationError extends Error {
  constructor(problems) {
    super(
      `Invalid trading-core configuration:\n${problems.map((problem) => `  - ${problem}`).join('\n')}`,
    );
    this.name = 'TradingConfigurationError';
    this.problems = problems;
  }
}

function present(value) {
  return value !== undefined && value !== null && String(value).trim() !== '';
}

function readInteger(source, name, problems) {
  if (!present(source[name])) return DEFAULTS[name];
  const raw = String(source[name]).trim();
  const value = Number(raw);
  const [min, max] = INTEGER_RANGES[name];
  if (!Number.isInteger(value) || value < min || value > max) {
    problems.push(`${name} must be an integer between ${min} and ${max} (received "${raw}").`);
    return DEFAULTS[name];
  }
  return value;
}

/**
 * Builds the module configuration from an environment bag. Pure: no I/O, so it
 * can be unit-tested with crafted values.
 *
 * @param {NodeJS.ProcessEnv | Record<string, string | undefined>} [source]
 */
export function loadTradingConfig(source = process.env) {
  const problems = [];

  const nodeEnvRaw = present(source.NODE_ENV)
    ? String(source.NODE_ENV).trim().toLowerCase()
    : 'development';
  const nodeEnv = ['development', 'test', 'production'].includes(nodeEnvRaw)
    ? nodeEnvRaw
    : 'development';
  if (nodeEnv !== nodeEnvRaw) {
    problems.push(
      `NODE_ENV must be one of development, test, production (received "${nodeEnvRaw}").`,
    );
  }

  const providerInput = present(source.MARKET_DATA_PROVIDER)
    ? String(source.MARKET_DATA_PROVIDER).trim().toLowerCase()
    : DEFAULTS.MARKET_DATA_PROVIDER;
  const providerRaw = PROVIDER_ALIASES[providerInput] ?? providerInput;
  if (!PROVIDERS.includes(providerRaw)) {
    problems.push(
      `MARKET_DATA_PROVIDER must be one of ${PROVIDERS.join(', ')} (received "${providerRaw}").`,
    );
  }

  // Production guard: the deterministic mock provider is test-only.
  if (nodeEnv === 'production' && providerRaw === 'mock') {
    problems.push(
      'MARKET_DATA_PROVIDER=mock is refused in production. The mock provider is test-only; use yahoo.',
    );
  }

  const timezoneRaw = present(source.MARKET_TIMEZONE)
    ? String(source.MARKET_TIMEZONE).trim()
    : DEFAULTS.MARKET_TIMEZONE;
  try {
    // Throws RangeError for an unknown zone.
    new Intl.DateTimeFormat('en-CA', { timeZone: timezoneRaw });
  } catch {
    problems.push(`MARKET_TIMEZONE is not a valid IANA time zone (received "${timezoneRaw}").`);
  }

  const schedulerRaw = present(source.ENABLE_SCHEDULER)
    ? String(source.ENABLE_SCHEDULER).trim().toLowerCase()
    : 'false';
  const schedulerEnabled =
    schedulerRaw === 'true' || schedulerRaw === '1' || schedulerRaw === 'yes';

  const config = {
    NODE_ENV: nodeEnv,
    MARKET_DATA_PROVIDER: providerRaw,
    MARKET_TIMEZONE: timezoneRaw,
    ENABLE_SCHEDULER: schedulerEnabled,
  };

  for (const name of Object.keys(INTEGER_RANGES)) {
    config[name] = readInteger(source, name, problems);
  }

  if (problems.length > 0) {
    throw new TradingConfigurationError(problems);
  }

  return Object.freeze({
    ...config,
    isProduction: nodeEnv === 'production',
    isTest: nodeEnv === 'test',
  });
}

/**
 * Configuration for this process. Parsed once at import time: an invalid value
 * fails startup instead of failing the first request.
 */
export const env = loadTradingConfig();
