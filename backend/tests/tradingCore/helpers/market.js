import { toMoneyString } from '../../../src/modules/trading-core/utils/money.js';
import { pool } from './db.js';

export async function createInstrument(overrides = {}) {
  const symbol = overrides.symbol ?? 'TESTCO';
  const providerSymbol = overrides.providerSymbol ?? `${symbol}.NS`;
  const instrumentType = overrides.instrumentType ?? 'equity';

  const { rows } = await pool.query(
    `INSERT INTO instruments
       (exchange, symbol, provider_symbol, name, sector, instrument_type, is_active, is_tradable)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     RETURNING *`,
    [
      overrides.exchange ?? 'NSE',
      symbol,
      providerSymbol,
      overrides.name ?? 'Test Company',
      overrides.sector ?? null,
      instrumentType,
      overrides.isActive ?? true,
      instrumentType === 'index' ? false : (overrides.isTradable ?? true),
    ],
  );
  return rows[0];
}

export async function insertQuote(instrumentId, overrides = {}) {
  const price = overrides.price ?? '100.0000';
  const previousClose = overrides.previousClose ?? '95.0000';
  const changePercent = overrides.changePercent ?? '5.2632';
  const providerTime = overrides.providerTime ?? new Date();
  const fetchedAt = overrides.fetchedAt ?? new Date();

  await pool.query(
    `INSERT INTO market_quotes
       (instrument_id, price, previous_close, open, high, low, change, change_percent,
        volume, market_state, provider_time, fetched_at, source)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
     ON CONFLICT (instrument_id) DO UPDATE
       SET price = EXCLUDED.price,
           change_percent = EXCLUDED.change_percent,
           volume = EXCLUDED.volume,
           provider_time = EXCLUDED.provider_time,
           fetched_at = EXCLUDED.fetched_at`,
    [
      instrumentId,
      price,
      previousClose,
      price,
      price,
      price,
      overrides.change ?? '5.0000',
      changePercent,
      overrides.volume ?? 1000,
      overrides.marketState ?? 'closed',
      providerTime,
      fetchedAt,
      overrides.source ?? 'mock',
    ],
  );
}

export function stubQuote(
  providerSymbol,
  { price = 100, previousClose = 95, marketState = 'closed', providerTime = new Date() } = {},
) {
  const change = price - previousClose;
  return {
    providerSymbol,
    price: toMoneyString(price),
    previousClose: toMoneyString(previousClose),
    open: toMoneyString(price),
    high: toMoneyString(price),
    low: toMoneyString(price),
    change: toMoneyString(change),
    changePercent: toMoneyString((change / previousClose) * 100, 4),
    volume: 1000,
    marketState,
    providerTime,
    fetchedAt: new Date(),
    source: 'stub',
  };
}

export function chartPoints(days = 40, { start = 100 } = {}) {
  const now = Date.now();
  return Array.from({ length: days }, (_, index) => {
    const close = start + index;
    return {
      t: new Date(now - (days - index) * 24 * 60 * 60 * 1000),
      o: close,
      h: close + 1,
      l: close - 1,
      c: close,
      v: 1000 + index,
    };
  });
}

/**
 * Deterministic provider stub. Tests must never hit the network; this is
 * injected through setMarketDataProvider().
 */
export function createStubProvider() {
  return {
    name: 'stub',
    calls: { quotes: 0, chart: 0, profile: 0, validate: 0 },
    failQuotes: null,
    quotePrice: 100,

    async getQuotes(symbols) {
      this.calls.quotes += 1;
      if (this.failQuotes) throw this.failQuotes;
      return symbols.map((symbol) => stubQuote(symbol, { price: this.quotePrice }));
    },

    async getChart() {
      this.calls.chart += 1;
      if (this.failChart) throw this.failChart;
      return {
        previousClose: '99.0000',
        points: chartPoints(),
        asOf: new Date(),
        source: 'stub',
      };
    },

    async getProfile() {
      this.calls.profile += 1;
      return {
        name: 'Stub Company',
        sector: 'Technology',
        industry: 'Software',
        description: 'Deterministic stub profile.',
        website: null,
      };
    },

    async validateSymbol(symbol) {
      this.calls.validate += 1;
      return {
        valid: !/INVALID/i.test(symbol),
        symbol,
        name: 'Stub Company',
        instrumentType: symbol.startsWith('^') ? 'INDEX' : 'EQUITY',
      };
    },
  };
}
