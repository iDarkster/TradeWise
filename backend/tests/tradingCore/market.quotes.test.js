import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { pool, resetDatabase } from './helpers/db.js';
import { createInstrument, createStubProvider, insertQuote } from './helpers/market.js';
import {
  resetMarketDataProvider,
  setMarketDataProvider,
} from '../../src/modules/trading-core/services/marketData/providers/index.js';
import {
  getQuote,
  getQuotes,
  getTradablePrice,
  resetQuoteState,
} from '../../src/modules/trading-core/services/marketData/quote.service.js';
import * as quoteRepo from '../../src/modules/trading-core/repositories/quote.repository.js';

// Far enough ahead that "now" is always after the quote's provider_time, so the
// 120s staleness window behaves the same whenever the suite runs.
const FUTURE_WEEKDAY_OPEN = new Date('2030-12-03T10:30:00+05:30'); // Tuesday, open
const FUTURE_SATURDAY = new Date('2030-12-07T12:00:00+05:30');

let stub;

beforeEach(async () => {
  await resetDatabase();
  resetQuoteState();
  stub = createStubProvider();
  setMarketDataProvider(stub);
});

afterAll(async () => {
  resetMarketDataProvider();
  // pool is shared for the whole run; never closed by a single file
});

describe('quote.service', () => {
  it('fetches, normalizes and persists a quote with decimal strings', async () => {
    const instrument = await createInstrument({ symbol: 'ACME' });
    stub.quotePrice = 250.5;

    const [quote] = await getQuotes([instrument.id]);

    expect(stub.calls.quotes).toBe(1);
    expect(typeof quote.price).toBe('string');
    expect(quote.price).toBe('250.5000');
    expect(quote.change).toBe('155.5000');
    expect(quote.changePercent).toBe('163.6842');
    expect(quote.currency).toBe('INR');
    expect(quote.source).toBe('stub');

    const rows = await pool.query('SELECT price, source FROM market_quotes');
    expect(rows.rowCount).toBe(1);
    expect(rows.rows[0].price).toBe('250.5000');
  });

  it('serves a fresh cached quote without calling the provider', async () => {
    const instrument = await createInstrument();
    await getQuotes([instrument.id]);
    expect(stub.calls.quotes).toBe(1);

    const [quote] = await getQuotes([instrument.id]);
    expect(stub.calls.quotes).toBe(1);
    expect(quote.isStale).toBe(false);
  });

  it('refreshes once the cache is older than the closed-market window', async () => {
    const instrument = await createInstrument();
    await getQuotes([instrument.id]);
    expect(stub.calls.quotes).toBe(1);

    stub.quotePrice = 300;
    resetQuoteState();
    const [quote] = await getQuotes([instrument.id], { now: FUTURE_SATURDAY });

    expect(stub.calls.quotes).toBe(2);
    expect(quote.price).toBe('300.0000');
  });

  it('serves cached data with staleReason when the provider fails', async () => {
    const instrument = await createInstrument();
    await insertQuote(instrument.id, {
      price: '110.0000',
      fetchedAt: new Date(Date.now() - 60 * 60 * 1000),
    });
    stub.failQuotes = new Error('provider down');

    const [quote] = await getQuotes([instrument.id]);

    expect(quote.price).toBe('110.0000');
    expect(quote.isStale).toBe(true);
    expect(quote.staleReason).toBe('PROVIDER_UNAVAILABLE');
  });

  it('returns 503 MARKET_DATA_UNAVAILABLE when there is no cache at all', async () => {
    const instrument = await createInstrument();
    stub.failQuotes = new Error('provider down');

    await expect(getQuote(instrument.id)).rejects.toMatchObject({
      statusCode: 503,
      code: 'MARKET_DATA_UNAVAILABLE',
    });
  });

  it('shares one provider call across concurrent requests (single-flight)', async () => {
    const instrument = await createInstrument();

    await Promise.all(Array.from({ length: 10 }, () => getQuotes([instrument.id])));

    expect(stub.calls.quotes).toBe(1);
  });

  it('never regresses the cached quote to an older provider_time', async () => {
    const instrument = await createInstrument();

    const newer = {
      instrumentId: instrument.id,
      price: '110.0000',
      previousClose: '100.0000',
      open: '105.0000',
      high: '112.0000',
      low: '99.0000',
      change: '10.0000',
      changePercent: '10.0000',
      volume: 100,
      marketState: 'closed',
      providerTime: new Date('2026-01-02T10:00:00Z'),
      source: 'test',
    };

    await quoteRepo.upsertMany([newer]);
    await quoteRepo.upsertMany([
      { ...newer, price: '105.0000', providerTime: new Date('2026-01-01T10:00:00Z') },
    ]);

    const row = await quoteRepo.findById(instrument.id);
    expect(row.price).toBe('110.0000');
  });

  it('marks quotes stale when the market is open and the quote is older than 120s', async () => {
    const instrument = await createInstrument();
    await getQuotes([instrument.id]);

    const [quote] = await getQuotes([instrument.id], { now: FUTURE_WEEKDAY_OPEN });
    expect(quote.isStale).toBe(true);
  });

  it('getTradablePrice returns facts only and rejects inactive/non-tradable rows', async () => {
    const instrument = await createInstrument({ symbol: 'TRADE' });
    await getQuotes([instrument.id]);
    const facts = await getTradablePrice(instrument.id);

    expect(Object.keys(facts).sort()).toEqual(
      ['ageSeconds', 'asOf', 'instrumentId', 'isStale', 'marketState', 'price'].sort(),
    );
    expect(typeof facts.price).toBe('string');

    const index = await createInstrument({
      symbol: 'NIFTYX',
      providerSymbol: '^NIFTYX',
      instrumentType: 'index',
    });
    await expect(getTradablePrice(index.id)).rejects.toMatchObject({
      statusCode: 404,
      code: 'INSTRUMENT_NOT_FOUND',
    });

    const inactive = await createInstrument({ symbol: 'GONE', isActive: false });
    await expect(getTradablePrice(inactive.id)).rejects.toMatchObject({
      statusCode: 404,
    });

    await expect(getQuotes(['00000000-0000-4000-8000-000000000000'])).rejects.toMatchObject({
      code: 'INSTRUMENT_NOT_FOUND',
    });
  });
});
