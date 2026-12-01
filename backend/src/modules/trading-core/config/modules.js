/**
 * Module-flag resolution for the trading-core module.
 *
 * `TRADING_CORE_MODULES` is a comma-separated list of the modules to mount.
 * Allowed values: market, watchlist, wallet, charges, trading, portfolio.
 * Default: `market` (only the market module is live out of the box).
 *
 * Dependencies are enforced:
 *   - trading  requires wallet + charges + market + portfolio
 *   - portfolio requires market + wallet
 *   - watchlist requires market
 *
 * Unknown names or unmet dependencies throw a clear error at init time.
 */

export const ALL_MODULES = Object.freeze([
  'market',
  'watchlist',
  'wallet',
  'charges',
  'trading',
  'portfolio',
]);

const ALLOWED = new Set(ALL_MODULES);

const DEPENDENCIES = Object.freeze({
  trading: ['wallet', 'charges', 'market', 'portfolio'],
  portfolio: ['market', 'wallet'],
  watchlist: ['market'],
});

export class TradingModuleConfigurationError extends Error {
  constructor(problems) {
    super(
      `Invalid TRADING_CORE_MODULES configuration:\n${problems.map((p) => `  - ${p}`).join('\n')}`,
    );
    this.name = 'TradingModuleConfigurationError';
    this.problems = problems;
  }
}

function present(value) {
  return value !== undefined && value !== null && String(value).trim() !== '';
}

/**
 * Validates and normalises a list of module names.
 *
 * @param {string[] | string} input
 * @returns {string[]}
 */
export function parseEnabledModules(input) {
  const raw = Array.isArray(input)
    ? input
    : String(input ?? '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

  const problems = [];
  const enabled = [];
  const seen = new Set();

  for (const name of raw) {
    const lower = name.toLowerCase();
    if (!ALLOWED.has(lower)) {
      problems.push(`unknown module "${name}" (allowed: ${[...ALLOWED].join(', ')})`);
      continue;
    }
    if (seen.has(lower)) continue;
    seen.add(lower);
    enabled.push(lower);
  }

  // Default when nothing was given.
  if (enabled.length === 0 && problems.length === 0) {
    enabled.push('market');
  }

  for (const [mod, deps] of Object.entries(DEPENDENCIES)) {
    if (enabled.includes(mod)) {
      for (const dep of deps) {
        if (!enabled.includes(dep)) {
          problems.push(`module "${mod}" requires "${dep}" to also be enabled`);
        }
      }
    }
  }

  if (problems.length > 0) {
    throw new TradingModuleConfigurationError(problems);
  }

  return enabled;
}

/**
 * Reads the enabled module list from an environment bag.
 *
 * @param {NodeJS.ProcessEnv | Record<string, string | undefined>} [source]
 * @returns {string[]}
 */
export function loadEnabledModules(source = process.env) {
  if (present(source.TRADING_CORE_MODULES)) {
    return parseEnabledModules(String(source.TRADING_CORE_MODULES));
  }
  // Tests keep the full surface by default so the ported suite keeps its
  // coverage; non-test processes default to the production-safe `market` only.
  if (String(source.NODE_ENV ?? '').toLowerCase() === 'test') {
    return [...ALL_MODULES];
  }
  return ['market'];
}