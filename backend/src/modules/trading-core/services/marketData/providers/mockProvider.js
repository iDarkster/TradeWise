import { env } from '../../../config/tradingConfig.js';
import { toMoneyString } from '../../../utils/money.js';
import MarketDataProvider from './MarketDataProvider.js';

function hashSymbol(symbol) {
  let hash = 0;
  for (let index = 0; index < symbol.length; index += 1) {
    hash = (hash * 31 + symbol.charCodeAt(index)) % 1_000_000;
  }
  return hash;
}

function basePrice(symbol) {
  return 100 + (hashSymbol(symbol) % 4900) + 0.5;
}

const IST_DAY = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

function istDay(date) {
  return IST_DAY.format(date);
}

function addDays(day, delta) {
  const [year, month, date] = day.split('-').map(Number);
  const value = new Date(Date.UTC(year, month - 1, date));
  value.setUTCDate(value.getUTCDate() + delta);
  return value.toISOString().slice(0, 10);
}

function isWeekend(day) {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  return weekday === 0 || weekday === 6;
}

/** Most recent N trading dates (IST), newest first, skipping weekends. */
function tradingDays(now, count) {
  const days = [];
  let cursor = istDay(now);
  while (days.length < count) {
    if (!isWeekend(cursor)) days.push(cursor);
    cursor = addDays(cursor, -1);
  }
  return days;
}

/**
 * Deterministic intraday candles for whole sessions, so weekend and holiday
 * tests exercise the same shape the real provider returns.
 */
function intradayCandles(symbol, { interval, sessions, now }) {
  const step = interval === '30m' ? 30 : 5;
  const days = tradingDays(now, sessions).reverse();
  const start = basePrice(symbol);
  const points = [];

  days.forEach((day, dayIndex) => {
    const sessionStart = new Date(`${day}T09:15:00+05:30`).getTime();
    const candles = Math.floor((15 * 60 + 30 - (9 * 60 + 15)) / step) + 1;
    for (let index = 0; index < candles; index += 1) {
      const close =
        start + dayIndex * 1.5 + index * 0.05 + Math.sin((dayIndex * 10 + index) / 4) * 2;
      points.push({
        t: new Date(sessionStart + index * step * 60 * 1000),
        o: Number((close - 0.2).toFixed(2)),
        h: Number((close + 0.6).toFixed(2)),
        l: Number((close - 0.7).toFixed(2)),
        c: Number(close.toFixed(2)),
        v: 5_000 + index * 3,
      });
    }
  });

  return points;
}

/**
 * Deterministic in-memory provider. Used only by automated tests (or explicit
 * local configuration); refuses to instantiate in production. Every record it
 * produces carries source="mock".
 */
export default class MockProvider extends MarketDataProvider {
  constructor({ now = () => new Date() } = {}) {
    super('mock');
    if (env.isProduction) {
      throw new Error('The mock market data provider cannot be used in production');
    }
    this.now = now;
    this.calls = { quotes: 0, chart: 0, profile: 0, validate: 0 };
  }

  async getQuotes(providerSymbols) {
    this.calls.quotes += 1;
    const fetchedAt = this.now();
    return [...new Set(providerSymbols)].map((symbol) => {
      const price = basePrice(symbol);
      const previousClose = price - 12.5;
      const change = price - previousClose;
      return {
        providerSymbol: symbol,
        price: toMoneyString(price),
        previousClose: toMoneyString(previousClose),
        open: toMoneyString(price - 4),
        high: toMoneyString(price + 9),
        low: toMoneyString(price - 11),
        change: toMoneyString(change),
        changePercent: toMoneyString((change / previousClose) * 100, 4),
        volume: 100_000 + (hashSymbol(symbol) % 900_000),
        marketState: 'closed',
        providerTime: fetchedAt,
        fetchedAt,
        source: 'mock',
      };
    });
  }

  async getChart(providerSymbol, { range = '1Y', interval } = {}) {
    this.calls.chart += 1;
    const now = this.now();

    if (range === '1D' || range === '1W') {
      const points = intradayCandles(providerSymbol, {
        interval: interval ?? (range === '1D' ? '5m' : '30m'),
        sessions: range === '1D' ? 5 : 10,
        now,
      });
      return {
        previousClose: toMoneyString(Number(points[0].o) - 1),
        points,
        asOf: points.at(-1).t,
        source: 'mock',
      };
    }

    const days = range === '1M' ? 31 : 366;
    const start = basePrice(providerSymbol);

    const points = Array.from({ length: days }, (_, index) => {
      const close = start + Math.sin(index / 5) * 5 + index * 0.1;
      const date = new Date(now.getTime() - (days - index) * 24 * 60 * 60 * 1000);
      return {
        t: date,
        o: Number(close.toFixed(2)),
        h: Number((close + 2).toFixed(2)),
        l: Number((close - 2).toFixed(2)),
        c: Number(close.toFixed(2)),
        v: 250_000 + index,
      };
    });

    return {
      previousClose: toMoneyString(start - 1),
      points,
      asOf: now,
      source: 'mock',
    };
  }

  async getProfile(providerSymbol) {
    this.calls.profile += 1;
    return {
      name: `Mock ${providerSymbol.replace(/\.NS$/, '')}`,
      sector: 'Technology',
      industry: 'Software',
      description: 'Deterministic mock company profile for automated tests.',
      website: null,
    };
  }

  async validateSymbol(providerSymbol) {
    this.calls.validate += 1;
    if (!providerSymbol || /INVALID/i.test(providerSymbol)) {
      return { valid: false, symbol: providerSymbol, name: null, instrumentType: null };
    }
    return {
      valid: true,
      symbol: providerSymbol,
      name: `Mock ${providerSymbol}`,
      instrumentType: providerSymbol.startsWith('^') ? 'INDEX' : 'EQUITY',
    };
  }
}
