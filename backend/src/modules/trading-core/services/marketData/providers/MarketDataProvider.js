/**
 * Interface every market-data provider implements. All methods return OUR
 * normalized shapes — never raw provider payloads.
 *
 * @typedef {object} NormalizedQuote
 * @property {string} providerSymbol
 * @property {string} price decimal string, 4dp
 * @property {string|null} previousClose
 * @property {string|null} open
 * @property {string|null} high
 * @property {string|null} low
 * @property {string|null} change
 * @property {string|null} changePercent
 * @property {number|null} volume
 * @property {'open'|'closed'|'pre'|'post'|'unknown'} marketState
 * @property {Date} providerTime
 * @property {Date} fetchedAt
 * @property {string} source
 *
 * @typedef {object} NormalizedChartPoint
 * @property {Date} t
 * @property {number} o
 * @property {number} h
 * @property {number} l
 * @property {number} c
 * @property {number|null} v
 *
 * @typedef {object} NormalizedChart
 * @property {string|null} previousClose decimal string
 * @property {NormalizedChartPoint[]} points
 * @property {Date} asOf
 * @property {string} source
 *
 * @typedef {object} NormalizedProfile
 * @property {string|null} name
 * @property {string|null} sector
 * @property {string|null} industry
 * @property {string|null} description
 * @property {string|null} website
 *
 * @typedef {object} SymbolValidation
 * @property {boolean} valid
 * @property {string} symbol
 * @property {string|null} name
 * @property {string|null} instrumentType
 */

/**
 * Provider failure with a stable code. `retryable` drives the retry policy and
 * the message is safe to log (never sent verbatim to API clients).
 */
export class ProviderError extends Error {
  constructor(message, { code = 'PROVIDER_ERROR', retryable = false, cause } = {}) {
    super(message);
    this.name = 'ProviderError';
    this.code = code;
    this.retryable = retryable;
    if (cause) this.cause = cause;
  }
}

/**
 * @interface MarketDataProvider
 *
 * @property {string} name
 *
 * @function getQuotes
 * @param {string[]} providerSymbols
 * @returns {Promise<NormalizedQuote[]>}
 *
 * @function getChart
 * @param {string} providerSymbol
 * @param {{ range: string, interval: string }} options
 * @returns {Promise<NormalizedChart>}
 *
 * @function getProfile
 * @param {string} providerSymbol
 * @returns {Promise<NormalizedProfile|null>}
 *
 * @function validateSymbol
 * @param {string} providerSymbol
 * @returns {Promise<SymbolValidation>}
 */
export default class MarketDataProvider {
  constructor(name) {
    this.name = name;
  }
}
