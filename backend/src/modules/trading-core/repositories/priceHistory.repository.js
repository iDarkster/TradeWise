import { pool } from '../db/pool.js';

/** Idempotently upserts daily candles (history is permanent reference data). */
export async function upsertDaily(instrumentId, candles, source, db = pool) {
  if (candles.length === 0) return 0;

  const values = [];
  const params = [instrumentId, source];
  candles.forEach((candle, index) => {
    const base = index * 6 + 3;
    values.push(
      `($1, $${base}, $${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $2)`,
    );
    params.push(candle.date, candle.open, candle.high, candle.low, candle.close, candle.volume);
  });

  const { rowCount } = await db.query(
    `INSERT INTO price_history (instrument_id, trade_date, open, high, low, close, volume, source)
     VALUES ${values.join(', ')}
     ON CONFLICT (instrument_id, trade_date) DO UPDATE
       SET open = EXCLUDED.open,
           high = EXCLUDED.high,
           low = EXCLUDED.low,
           close = EXCLUDED.close,
           volume = EXCLUDED.volume,
           source = EXCLUDED.source`,
    params,
  );
  return rowCount;
}

export async function getRange(instrumentId, from, to, db = pool) {
  const { rows } = await db.query(
    `SELECT trade_date, open, high, low, close, volume, source
       FROM price_history
      WHERE instrument_id = $1
        AND trade_date BETWEEN $2 AND $3
      ORDER BY trade_date ASC`,
    [instrumentId, from, to],
  );
  return rows;
}

export async function countForInstrument(instrumentId, db = pool) {
  const { rows } = await db.query(
    `SELECT count(*)::int AS total FROM price_history WHERE instrument_id = $1`,
    [instrumentId],
  );
  return rows[0]?.total ?? 0;
}

/** Close of the newest trading day strictly before `date` (YYYY-MM-DD). */
export async function closeBefore(instrumentId, date, db = pool) {
  const { rows } = await db.query(
    `SELECT close
       FROM price_history
      WHERE instrument_id = $1
        AND trade_date < $2
      ORDER BY trade_date DESC
      LIMIT 1`,
    [instrumentId, date],
  );
  return rows[0]?.close ?? null;
}

/**
 * MAX(high)/MIN(low) over the trailing 365 days, plus the covered date range.
 * Returns null when the window holds no rows, so callers can trigger a sync
 * instead of inventing values.
 */
export async function stats(instrumentId, db = pool) {
  const { rows } = await db.query(
    `SELECT round(max(high), 4)::text AS high,
            round(min(low), 4)::text AS low,
            to_char(min(trade_date), 'YYYY-MM-DD') AS from_date,
            to_char(max(trade_date), 'YYYY-MM-DD') AS to_date,
            count(*)::int AS total
       FROM price_history
      WHERE instrument_id = $1
        AND trade_date >= (CURRENT_DATE - INTERVAL '365 days')`,
    [instrumentId],
  );
  const row = rows[0];
  if (!row || row.total === 0) return null;
  return {
    fiftyTwoWeekHigh: row.high,
    fiftyTwoWeekLow: row.low,
    fiftyTwoWeekFrom: row.from_date,
    fiftyTwoWeekTo: row.to_date,
  };
}

export async function newestTradeDate(instrumentId = null, db = pool) {
  const { rows } = await db.query(
    `SELECT max(trade_date) AS newest
       FROM price_history
      WHERE ($1::uuid IS NULL OR instrument_id = $1)`,
    [instrumentId],
  );
  return rows[0]?.newest ?? null;
}

/** Last N daily closes per instrument, ascending, for list sparklines. */
export async function sparklines(instrumentIds, days = 30, db = pool) {
  if (instrumentIds.length === 0) return new Map();

  const { rows } = await db.query(
    `SELECT instrument_id, trade_date, close
       FROM (
         SELECT instrument_id, trade_date, close,
                row_number() OVER (
                  PARTITION BY instrument_id ORDER BY trade_date DESC
                ) AS position
           FROM price_history
          WHERE instrument_id = ANY($1::uuid[])
       ) ranked
      WHERE position <= $2
      ORDER BY instrument_id, trade_date ASC`,
    [instrumentIds, days],
  );

  const map = new Map();
  for (const row of rows) {
    const list = map.get(row.instrument_id) ?? [];
    list.push(Number(row.close));
    map.set(row.instrument_id, list);
  }
  return map;
}
