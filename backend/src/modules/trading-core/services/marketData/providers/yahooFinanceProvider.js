import YahooFinance from 'yahoo-finance2';
import { env } from '../../../config/tradingConfig.js';
import { logger } from '../../../config/logger.js';
import { normalizeChart, normalizeProfile, normalizeQuotes } from '../normalize.js';
import MarketDataProvider, { ProviderError } from './MarketDataProvider.js';
import { createSemaphore, sleep, withTimeout } from './semaphore.js';

const QUOTE_CHUNK_SIZE = 50;
const MAX_RETRIES = 2;
const SOURCE = 'yahoo';

const RANGE_CONFIG = {
  // Intraday windows are deliberately wider than the range itself: the chart
  // service keeps only the latest trading session(s), which makes weekends and
  // holidays return the most recent session instead of an empty series.
  '1D': { days: 7, interval: '5m' },
  '1W': { days: 14, interval: '30m' },
  '1M': { days: 31, interval: '1d' },
  '3M': { days: 93, interval: '1d' },
  '6M': { days: 186, interval: '1d' },
  '1Y': { days: 366, interval: '1d' },
  '3Y': { days: 1098, interval: '1wk' },
  '5Y': { days: 1830, interval: '1wk' },
  ALL: { days: 365 * 40, interval: '1mo' },
};

function mapProviderError(error) {
  if (error instanceof ProviderError) return error;

  const message = String(error?.message ?? '').toLowerCase();
  if (error?.name === 'TimeoutError' || /timed out/.test(message)) {
    return new ProviderError('Market data provider timed out', {
      code: 'PROVIDER_TIMEOUT',
      retryable: true,
      cause: error,
    });
  }
  if (/429|too many requests|rate limit/.test(message)) {
    return new ProviderError('Market data provider rate limit', {
      code: 'PROVIDER_RATE_LIMITED',
      retryable: true,
      cause: error,
    });
  }
  if (/econn|enotfound|fetch failed|socket|network|5\d\d/.test(message)) {
    return new ProviderError('Market data provider unavailable', {
      code: 'PROVIDER_UNAVAILABLE',
      retryable: true,
      cause: error,
    });
  }
  return new ProviderError('Market data provider returned an unusable response', {
    code: 'PROVIDER_BAD_RESPONSE',
    retryable: false,
    cause: error,
  });
}

/**
 * Yahoo Finance (unofficial) adapter. Responses are fetched with result
 * validation disabled and normalized here, so a provider schema drift cannot
 * crash request handling.
 */
export default class YahooFinanceProvider extends MarketDataProvider {
  constructor() {
    super('yahoo');
    if (env.isTest) {
      throw new Error('The Yahoo market data provider must not be used in automated tests');
    }

    this.client = new YahooFinance({
      suppressNotices: ['yahooSurvey'],
      versionCheck: false,
    });
    this.limit = createSemaphore(env.PROVIDER_MAX_CONCURRENCY);
  }

  async #call(label, fn) {
    let attempt = 0;
    for (;;) {
      try {
        return await withTimeout(this.limit(fn), env.PROVIDER_TIMEOUT_MS, label);
      } catch (rawError) {
        const error = mapProviderError(rawError);
        if (!error.retryable || attempt >= MAX_RETRIES) throw error;

        const backoff = Math.min(2000, 300 * 2 ** attempt) * (0.5 + Math.random());
        attempt += 1;
        logger.warn(
          { provider: SOURCE, label, attempt, code: error.code },
          'Retrying market data provider call',
        );
        await sleep(backoff);
      }
    }
  }

  async getQuotes(providerSymbols) {
    const symbols = [...new Set(providerSymbols.filter(Boolean))];
    const fetchedAt = new Date();
    const quotes = [];
    let rejected = 0;

    for (let index = 0; index < symbols.length; index += QUOTE_CHUNK_SIZE) {
      const chunk = symbols.slice(index, index + QUOTE_CHUNK_SIZE);
      const raw = await this.#call(`quote:${chunk.length}`, () =>
        this.client.quote(chunk, {}, { validateResult: false }),
      );
      const normalized = normalizeQuotes(raw, { source: SOURCE, fetchedAt });
      quotes.push(...normalized.quotes);
      rejected += normalized.rejected;
    }

    if (rejected > 0) {
      logger.warn({ provider: SOURCE, rejected }, 'Some provider quotes were discarded');
    }
    return quotes;
  }

  async getChart(providerSymbol, { range, interval } = {}) {
    const config = RANGE_CONFIG[range] ?? RANGE_CONFIG['1Y'];
    const period1 = new Date(Date.now() - config.days * 24 * 60 * 60 * 1000);

    const raw = await this.#call(`chart:${providerSymbol}:${range}`, () =>
      this.client.chart(
        providerSymbol,
        {
          period1,
          period2: new Date(),
          interval: interval ?? config.interval,
          return: 'array',
        },
        { validateResult: false },
      ),
    );

    return normalizeChart(raw, { source: SOURCE });
  }

  async getProfile(providerSymbol) {
    const [rawQuote, rawSummary] = await Promise.all([
      this.#call(`profile-quote:${providerSymbol}`, () =>
        this.client.quote(providerSymbol, {}, { validateResult: false }),
      ),
      this.#call(`profile-summary:${providerSymbol}`, () =>
        this.client.quoteSummary(
          providerSymbol,
          { modules: ['assetProfile'] },
          { validateResult: false },
        ),
      ),
    ]);

    const quote = Array.isArray(rawQuote) ? rawQuote[0] : rawQuote;
    return normalizeProfile(rawSummary?.assetProfile, quote);
  }

  async validateSymbol(providerSymbol) {
    const raw = await this.#call(`validate:${providerSymbol}`, () =>
      this.client.quote(providerSymbol, {}, { validateResult: false }),
    );
    const quote = Array.isArray(raw) ? raw[0] : raw;
    const price = Number(quote?.regularMarketPrice);

    if (!quote?.symbol || !Number.isFinite(price) || price <= 0) {
      return { valid: false, symbol: providerSymbol, name: null, instrumentType: null };
    }

    return {
      valid: true,
      symbol: quote.symbol,
      name: quote.longName ?? quote.shortName ?? null,
      instrumentType: quote.quoteType ?? null,
    };
  }

  static rangeConfig(range) {
    return RANGE_CONFIG[range] ?? RANGE_CONFIG['1Y'];
  }
}
