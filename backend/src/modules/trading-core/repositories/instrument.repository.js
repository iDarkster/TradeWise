import { pool } from '../db/pool.js';

const COLUMNS = `id, exchange, symbol, provider_symbol, name, instrument_type, sector, industry,
  description, website, logo_url, currency, is_active, is_tradable, profile_synced_at,
  created_at, updated_at`;

/** Escapes LIKE wildcards so user input is matched literally. */
export function escapeLike(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_');
}

/**
 * @param {{ exchange: string, symbol: string, providerSymbol: string, name?: string | null, instrumentType: string, logoUrl?: string | null }} input
 * @param {import('pg').Pool | import('pg').PoolClient} [db]
 */
export async function create(
  { exchange, symbol, providerSymbol, name = null, instrumentType, logoUrl = null },
  db = pool,
) {
  const { rows } = await db.query(
    `INSERT INTO instruments (exchange, symbol, provider_symbol, name, instrument_type, is_tradable, logo_url)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING ${COLUMNS}`,
    [exchange, symbol, providerSymbol, name, instrumentType, instrumentType !== 'index', logoUrl],
  );
  return rows[0];
}

export async function findById(id, db = pool) {
  const { rows } = await db.query(`SELECT ${COLUMNS} FROM instruments WHERE id = $1`, [id]);
  return rows[0] ?? null;
}

export async function findByIds(ids, db = pool) {
  const { rows } = await db.query(`SELECT ${COLUMNS} FROM instruments WHERE id = ANY($1::uuid[])`, [
    ids,
  ]);
  return rows;
}

export async function findByProviderSymbol(providerSymbol, db = pool) {
  const { rows } = await db.query(`SELECT ${COLUMNS} FROM instruments WHERE provider_symbol = $1`, [
    providerSymbol,
  ]);
  return rows[0] ?? null;
}

export async function findBySymbol(exchange, symbol, db = pool) {
  const { rows } = await db.query(
    `SELECT ${COLUMNS} FROM instruments WHERE exchange = $1 AND upper(symbol) = upper($2)`,
    [exchange, symbol],
  );
  return rows[0] ?? null;
}

/** Case-insensitive symbol lookup across exchanges (indices are NSE/BSE only). */
export async function findBySymbolAnyExchange(symbol, db = pool) {
  const { rows } = await db.query(
    `SELECT ${COLUMNS} FROM instruments WHERE upper(symbol) = upper($1)
      ORDER BY exchange ASC LIMIT 1`,
    [symbol],
  );
  return rows[0] ?? null;
}

export async function listActive({ instrumentType } = {}, db = pool) {
  const { rows } = await db.query(
    `SELECT ${COLUMNS} FROM instruments
      WHERE is_active = true
        AND ($1::instrument_type IS NULL OR instrument_type = $1)
      ORDER BY symbol ASC`,
    [instrumentType ?? null],
  );
  return rows;
}

export async function listIndices(db = pool) {
  const { rows } = await db.query(
    `SELECT ${COLUMNS} FROM instruments
      WHERE is_active = true AND instrument_type = 'index'
      ORDER BY symbol ASC`,
  );
  return rows;
}

const ADMIN_FILTER = `
  WHERE ($1::text IS NULL OR symbol ILIKE '%' || $1 || '%' OR name ILIKE '%' || $1 || '%')
    AND ($2::instrument_type IS NULL OR instrument_type = $2)
    AND ($3::boolean IS NULL OR is_active = $3)
`;

export async function listAdmin({ search, type, isActive, limit, offset }, db = pool) {
  const [page, count] = await Promise.all([
    db.query(
      `SELECT ${COLUMNS} FROM instruments
       ${ADMIN_FILTER}
       ORDER BY is_active DESC, symbol ASC
       LIMIT $4 OFFSET $5`,
      [search || null, type ?? null, isActive ?? null, limit, offset],
    ),
    db.query(`SELECT count(*)::int AS total FROM instruments ${ADMIN_FILTER}`, [
      search || null,
      type ?? null,
      isActive ?? null,
    ]),
  ]);
  return { rows: page.rows, total: count.rows[0]?.total ?? 0 };
}

export async function update(id, patch, db = pool) {
  const { rows } = await db.query(
    `UPDATE instruments
        SET is_active = COALESCE($2, is_active),
            is_tradable = COALESCE($3, is_tradable),
            name = COALESCE($4, name),
            sector = CASE WHEN $5::boolean THEN $6 ELSE sector END,
            industry = CASE WHEN $7::boolean THEN $8 ELSE industry END
      WHERE id = $1
      RETURNING ${COLUMNS}`,
    [
      id,
      patch.isActive ?? null,
      patch.isTradable ?? null,
      patch.name ?? null,
      patch.sector !== undefined,
      patch.sector ?? null,
      patch.industry !== undefined,
      patch.industry ?? null,
    ],
  );
  return rows[0] ?? null;
}

export async function applyProfile(id, profile, db = pool) {
  const { rows } = await db.query(
    `UPDATE instruments
        SET name = COALESCE($2, name),
            sector = COALESCE($3, sector),
            industry = COALESCE($4, industry),
            description = COALESCE($5, description),
            website = COALESCE($6, website),
            logo_url = COALESCE($7, logo_url),
            profile_synced_at = now()
      WHERE id = $1
      RETURNING ${COLUMNS}`,
    [
      id,
      profile.name ?? null,
      profile.sector ?? null,
      profile.industry ?? null,
      profile.description ?? null,
      profile.website ?? null,
      profile.logoUrl ?? null,
    ],
  );
  return rows[0] ?? null;
}

export async function setLogoUrl(id, logoUrl, db = pool) {
  const { rows } = await db.query(
    `UPDATE instruments SET logo_url = $2 WHERE id = $1 RETURNING ${COLUMNS}`,
    [id, logoUrl],
  );
  return rows[0] ?? null;
}

/**
 * Ranked search over active instruments:
 * exact symbol > symbol prefix > name prefix > trigram similarity > contains.
 */
export async function search({ query, type, limit }, db = pool) {
  const escaped = escapeLike(query);
  const prefix = `${escaped}%`;
  const contains = `%${escaped}%`;

  const { rows } = await db.query(
    `SELECT ${COLUMNS},
            similarity(symbol, $1) AS symbol_similarity,
            similarity(name, $1) AS name_similarity
       FROM instruments
      WHERE is_active = true
        AND ($3::instrument_type IS NULL OR instrument_type = $3)
        AND (
          symbol ILIKE $2 ESCAPE '\\'
          OR name ILIKE $4 ESCAPE '\\'
          OR similarity(symbol, $1) > 0.2
          OR similarity(name, $1) > 0.15
        )
      ORDER BY
        CASE
          WHEN upper(symbol) = upper($1) THEN 0
          WHEN symbol ILIKE $2 ESCAPE '\\' THEN 1
          WHEN name ILIKE $2 ESCAPE '\\' THEN 2
          ELSE 3
        END ASC,
        GREATEST(similarity(symbol, $1), similarity(name, $1)) DESC,
        symbol ASC
      LIMIT $5`,
    [query, prefix, type ?? null, contains, limit],
  );
  return rows;
}

const SECTOR_SORTS = {
  avgChangePercent: 'avg_change_percent',
  sector: 'i.sector',
  instrumentCount: 'instrument_count',
};

/**
 * Sector performance for active, tradable equities with a cached quote.
 * The average is computed by PostgreSQL over NUMERIC, never in JS floats.
 */
export async function sectorAggregates({ sort = 'avgChangePercent', order = 'desc' }, db = pool) {
  const column = SECTOR_SORTS[sort] ?? SECTOR_SORTS.avgChangePercent;
  const direction = order === 'asc' ? 'ASC' : 'DESC';

  const { rows } = await db.query(
    `SELECT i.sector,
            count(*)::int AS instrument_count,
            count(*) FILTER (WHERE q.change_percent > 0)::int AS advancing,
            count(*) FILTER (WHERE q.change_percent < 0)::int AS declining,
            count(*) FILTER (WHERE q.change_percent = 0 OR q.change_percent IS NULL)::int AS unchanged,
            coalesce(round(avg(q.change_percent), 4), 0)::text AS avg_change_percent,
            max(q.provider_time) AS as_of
       FROM instruments i
       JOIN market_quotes q ON q.instrument_id = i.id
      WHERE i.is_active = true
        AND i.is_tradable = true
        AND i.instrument_type = 'equity'
        AND i.sector IS NOT NULL
      GROUP BY i.sector
      ORDER BY ${column} ${direction} NULLS LAST, i.sector ASC`,
  );
  return rows;
}

const STOCK_SORTS = {
  symbol: 'i.symbol',
  name: 'i.name',
  price: 'q.price',
  changePercent: 'q.change_percent',
  volume: 'q.volume',
};

/**
 * Paginated screener over cached quotes only. Sort columns come from a fixed
 * map, so no user input ever reaches the SQL text.
 */
export async function listStocks(
  { q = null, sector = null, sort, order, limit, offset },
  db = pool,
) {
  const column = STOCK_SORTS[sort] ?? STOCK_SORTS.symbol;
  const direction = order === 'desc' ? 'DESC' : 'ASC';
  const escaped = q ? `%${escapeLike(q)}%` : null;

  const filter = `
      WHERE i.is_active = true
        AND i.is_tradable = true
        AND i.instrument_type = 'equity'
        AND ($1::text IS NULL OR (i.symbol ILIKE $1 ESCAPE '\\' OR i.name ILIKE $1 ESCAPE '\\'))
        AND ($2::text IS NULL OR i.sector = $2)
  `;

  const [page, totals] = await Promise.all([
    db.query(
      `SELECT i.id, i.symbol, i.exchange, i.name, i.sector, i.instrument_type, i.currency, i.logo_url,
              q.price, q.previous_close, q.change, q.change_percent, q.volume,
              q.market_state, q.provider_time, q.fetched_at
         FROM instruments i
         JOIN market_quotes q ON q.instrument_id = i.id
         ${filter}
         ORDER BY ${column} ${direction} NULLS LAST, i.symbol ASC
         LIMIT $3 OFFSET $4`,
      [escaped, sector, limit, offset],
    ),
    db.query(
      `SELECT count(*)::int AS total, max(q.provider_time) AS as_of
         FROM instruments i
         JOIN market_quotes q ON q.instrument_id = i.id
         ${filter}`,
      [escaped, sector],
    ),
  ]);

  return {
    rows: page.rows,
    total: totals.rows[0]?.total ?? 0,
    asOf: totals.rows[0]?.as_of ?? null,
  };
}

export async function countAll(db = pool) {
  const { rows } = await db.query(`SELECT count(*)::int AS total FROM instruments`);
  return rows[0]?.total ?? 0;
}
