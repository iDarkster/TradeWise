import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { pool, resetDatabase } from './helpers/db.js';
import { createInstrument, insertQuote } from './helpers/market.js';
import { escapeLike } from '../../src/modules/trading-core/repositories/instrument.repository.js';
import { searchInstruments } from '../../src/modules/trading-core/services/marketData/search.service.js';
import { getMovers } from '../../src/modules/trading-core/services/marketData/movers.service.js';

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  // pool is shared for the whole run; never closed by a single file
});

describe('search.service', () => {
  it('ranks exact symbol matches first, then prefixes', async () => {
    await createInstrument({ symbol: 'RELIANCE', name: 'Reliance Industries' });
    await createInstrument({ symbol: 'RELIANCECAP', name: 'Reliance Capital' });
    await createInstrument({ symbol: 'HCLTECH', name: 'HCL Technologies' });

    const results = await searchInstruments({ q: 'reliance', limit: 10 });
    expect(results.map((row) => row.symbol).slice(0, 2)).toEqual(['RELIANCE', 'RELIANCECAP']);
  });

  it('escapes LIKE wildcards literally', async () => {
    expect(escapeLike('AB_C%')).toBe('AB\\_C\\%');
    expect(escapeLike('a\\b')).toBe('a\\\\b');

    await createInstrument({ symbol: 'ABCD', name: 'Plain Corp' });
    const results = await searchInstruments({ q: 'abcd', limit: 10 });
    expect(results.map((row) => row.symbol)).toContain('ABCD');
  });

  it('filters by type and hides inactive instruments', async () => {
    await createInstrument({ symbol: 'NIFTY50', providerSymbol: '^NSEI', instrumentType: 'index' });
    await createInstrument({ symbol: 'TATAPWR', name: 'Tata Power' });
    await createInstrument({ symbol: 'OLDCO', name: 'Old Company', isActive: false });

    const indices = await searchInstruments({ q: 'NIFTY', limit: 10, type: 'index' });
    expect(indices).toHaveLength(1);
    expect(indices[0].instrumentType).toBe('index');

    const inactive = await searchInstruments({ q: 'OLDCO', limit: 10 });
    expect(inactive).toEqual([]);
  });
});

describe('movers.service', () => {
  it('orders gainers/losers/volume and excludes indices, inactive and non-tradable rows', async () => {
    const gainer = await createInstrument({ symbol: 'GAIN' });
    const loser = await createInstrument({ symbol: 'LOSE' });
    const volume = await createInstrument({ symbol: 'VOL' });
    const index = await createInstrument({
      symbol: 'NIFTY50',
      providerSymbol: '^NSEI',
      instrumentType: 'index',
    });
    const inactive = await createInstrument({ symbol: 'DEAD', isActive: false });
    const nonTradable = await createInstrument({ symbol: 'HOLD', isTradable: false });

    await insertQuote(gainer.id, { changePercent: '9.5000', volume: 100 });
    await insertQuote(loser.id, { changePercent: '-7.2500', volume: 200 });
    await insertQuote(volume.id, { changePercent: '0.1000', volume: 900000 });
    await insertQuote(index.id, { changePercent: '50.0000', volume: 999999 });
    await insertQuote(inactive.id, { changePercent: '80.0000', volume: 999999 });
    await insertQuote(nonTradable.id, { changePercent: '70.0000', volume: 999999 });

    const gainers = await getMovers({ type: 'gainers', limit: 10 });
    expect(gainers.data.map((row) => row.symbol)).toEqual(['GAIN', 'VOL', 'LOSE']);
    expect(gainers.meta.count).toBe(3);
    expect(typeof gainers.data[0].price).toBe('string');

    const losers = await getMovers({ type: 'losers', limit: 10 });
    expect(losers.data.map((row) => row.symbol)).toEqual(['LOSE', 'VOL', 'GAIN']);

    const byVolume = await getMovers({ type: 'volume', limit: 10 });
    expect(byVolume.data[0].symbol).toBe('VOL');
  });

  it('attaches sparklines when requested', async () => {
    const instrument = await createInstrument({ symbol: 'SPARK' });
    await insertQuote(instrument.id, { changePercent: '2.0000' });
    await pool.query(
      `INSERT INTO price_history (instrument_id, trade_date, close, source)
       VALUES ($1, current_date - 2, 100, 'test'),
              ($1, current_date - 1, 101, 'test')`,
      [instrument.id],
    );

    const result = await getMovers({ type: 'gainers', limit: 10, sparkline: true });
    expect(result.data[0].sparkline).toEqual([100, 101]);
  });
});
