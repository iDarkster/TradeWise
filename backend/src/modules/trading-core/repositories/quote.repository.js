import { pool } from '../db/pool.js';

const QUOTE_COLUMNS = `instrument_id, price, previous_close, open, high, low, change,
  change_percent, volume, market_state, provider_time, fetched_at, source, updated_at`;

/**
 * Upserts quotes in one statement. A quote only overwrites when its
 * provider_time is at least as new as the stored one, so cached data never
 * regresses to an older provider snapshot.
 */
export async function upsertMany(quotes, db = pool) {
  if (quotes.length === 0) return 0;

  const values = [];
  const params = [];
  quotes.forEach((quote, index) => {
    const base = index * 12;
    values.push(
      `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6}, ` +
        `$${base + 7}, $${base + 8}, $${base + 9}, $${base + 10}, $${base + 11}, $${base + 12})`,
    );
    params.push(
      quote.instrumentId,
      quote.price,
      quote.previousClose,
      quote.open,
      quote.high,
      quote.low,
      quote.change,
      quote.changePercent,
      quote.volume,
      quote.marketState,
      quote.providerTime,
      quote.source,
    );
  });

  const { rowCount } = await db.query(
    `INSERT INTO market_quotes (
       instrument_id, price, previous_close, open, high, low,
       change, change_percent, volume, market_state, provider_time, source, fetched_at
     )
     VALUES ${values.map((value) => value.replace(/\)$/, ', now())')).join(', ')}
     ON CONFLICT (instrument_id) DO UPDATE
       SET price = EXCLUDED.price,
           previous_close = EXCLUDED.previous_close,
           open = EXCLUDED.open,
           high = EXCLUDED.high,
           low = EXCLUDED.low,
           change = EXCLUDED.change,
           change_percent = EXCLUDED.change_percent,
           volume = EXCLUDED.volume,
           market_state = EXCLUDED.market_state,
           provider_time = EXCLUDED.provider_time,
           fetched_at = now(),
           source = EXCLUDED.source
       WHERE market_quotes.provider_time <= EXCLUDED.provider_time`,
    params,
  );
  return rowCount;
}

export async function findByInstrumentIds(ids, db = pool) {
  const { rows } = await db.query(
    `SELECT ${QUOTE_COLUMNS} FROM market_quotes WHERE instrument_id = ANY($1::uuid[])`,
    [ids],
  );
  return rows;
}

export async function findById(instrumentId, db = pool) {
  const { rows } = await db.query(
    `SELECT ${QUOTE_COLUMNS} FROM market_quotes WHERE instrument_id = $1`,
    [instrumentId],
  );
  return rows[0] ?? null;
}

const MOVERS_ORDER = {
  gainers: 'q.change_percent DESC NULLS LAST',
  losers: 'q.change_percent ASC NULLS LAST',
  volume: 'q.volume DESC NULLS LAST',
};

export async function movers({ type, limit }, db = pool) {
  const order = MOVERS_ORDER[type] ?? MOVERS_ORDER.gainers;
  const { rows } = await db.query(
    `SELECT i.id AS instrument_id, i.symbol, i.exchange, i.name, i.currency, i.logo_url,
            q.price, q.previous_close, q.open, q.high, q.low, q.change,
            q.change_percent, q.volume, q.market_state, q.provider_time,
            q.fetched_at, q.source, q.updated_at
       FROM market_quotes q
       JOIN instruments i ON i.id = q.instrument_id
      WHERE i.is_active = true
        AND i.is_tradable = true
        AND i.instrument_type = 'equity'
      ORDER BY ${order}
      LIMIT $1`,
    [limit],
  );
  return rows;
}

export async function latestProviderTime(db = pool) {
  const { rows } = await db.query(
    `SELECT max(provider_time) AS max_time, max(fetched_at) AS max_fetch FROM market_quotes`,
  );
  return rows[0] ?? { max_time: null, max_fetch: null };
}

/** Status counters used by the admin market dashboard. */
export async function statusCounts({ staleAfterSeconds }, db = pool) {
  const { rows } = await db.query(
    `SELECT
       (SELECT count(*)::int FROM instruments WHERE is_active = true) AS active_instruments,
       (SELECT count(*)::int FROM market_quotes q
          JOIN instruments i ON i.id = q.instrument_id
         WHERE i.is_active = true) AS quoted_instruments,
       (SELECT count(*)::int FROM instruments i
          LEFT JOIN market_quotes q ON q.instrument_id = i.id
         WHERE i.is_active = true AND q.instrument_id IS NULL) AS missing_quotes,
       (SELECT count(*)::int FROM market_quotes
         WHERE fetched_at < now() - make_interval(secs => $1)) AS stale_quotes,
       (SELECT max(provider_time) FROM market_quotes) AS newest_provider_time,
       (SELECT min(provider_time) FROM market_quotes) AS oldest_provider_time,
       (SELECT max(fetched_at) FROM market_quotes) AS newest_fetch_time`,
    [staleAfterSeconds],
  );
  return rows[0];
}

/** Levels for the quote scheduler's closed-market skip rule. */
export async function freshnessStats(db = pool) {
  const { rows } = await db.query(
    `SELECT count(*)::int AS total,
            count(*) FILTER (WHERE fetched_at >= now() - make_interval(secs => $1))::int AS fresh
       FROM market_quotes q
       JOIN instruments i ON i.id = q.instrument_id
      WHERE i.is_active = true`,
    [900],
  );
  return rows[0] ?? { total: 0, fresh: 0 };
}
