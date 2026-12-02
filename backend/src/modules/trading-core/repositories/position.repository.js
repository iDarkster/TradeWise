import { pool } from '../db/pool.js';

/**
 * Positions — buy-to-sell lifecycle records, one OPEN row per user+instrument
 * (partial unique index) and unlimited CLOSED history.
 */
const COLUMNS = `id, user_id, instrument_id, status, opened_at, closed_at,
  bought_quantity, sold_quantity, buy_value, sell_value, buy_charges, sell_charges,
  gross_realized_pnl, realized_pnl, created_at, updated_at`;

/** Holding period in days (1dp). Open positions run up to now. */
const HOLDING_DAYS_SQL = `ROUND(
  (EXTRACT(EPOCH FROM (COALESCE(p.closed_at, now()) - p.opened_at)) / 86400.0)::numeric, 1
)::float8 AS holding_days`;

const SORT_SQL = {
  openedAt: 'p.opened_at',
  closedAt: 'p.closed_at',
  realizedPnl: 'p.realized_pnl',
  holdingDays: 'COALESCE(p.closed_at, now()) - p.opened_at',
};

export async function insert({ userId, instrumentId, openedAt }, client = pool) {
  const { rows } = await client.query(
    `INSERT INTO positions (user_id, instrument_id, status, opened_at)
     VALUES ($1, $2, 'OPEN', $3)
     RETURNING ${COLUMNS}`,
    [userId, instrumentId, openedAt],
  );
  return rows[0];
}

export async function findOpenForUpdate(userId, instrumentId, client = pool) {
  const { rows } = await client.query(
    `SELECT ${COLUMNS} FROM positions
      WHERE user_id = $1 AND instrument_id = $2 AND status = 'OPEN'
      FOR UPDATE`,
    [userId, instrumentId],
  );
  return rows[0] ?? null;
}

export async function findById(id, client = pool) {
  const { rows } = await client.query(`SELECT ${COLUMNS} FROM positions WHERE id = $1`, [id]);
  return rows[0] ?? null;
}

export async function findByIdForUser(id, userId, client = pool) {
  const { rows } = await client.query(
    `SELECT p.*, i.symbol, i.exchange, i.name, i.logo_url, ${HOLDING_DAYS_SQL}
       FROM positions p
       JOIN instruments i ON i.id = p.instrument_id
      WHERE p.id = $1 AND p.user_id = $2`,
    [id, userId],
  );
  return rows[0] ?? null;
}

/** Adds a buy to the open position. */
export async function applyBuy(id, { quantity, turnover, charges }, client = pool) {
  const { rows } = await client.query(
    `UPDATE positions
        SET bought_quantity = bought_quantity + $2,
            buy_value = buy_value + $3,
            buy_charges = buy_charges + $4
      WHERE id = $1
      RETURNING ${COLUMNS}`,
    [id, quantity, turnover, charges],
  );
  return rows[0];
}

/**
 * Adds a sell to the open position and closes it when the holding is empty.
 * Closing is part of the same UPDATE, so the position and the holding can never
 * disagree about whether the round trip is over.
 */
export async function applySell(
  id,
  { quantity, turnover, charges, grossPnl, netPnl, closeAt = null },
  client = pool,
) {
  const { rows } = await client.query(
    `UPDATE positions
        SET sold_quantity = sold_quantity + $2,
            sell_value = sell_value + $3,
            sell_charges = sell_charges + $4,
            gross_realized_pnl = gross_realized_pnl + $5,
            realized_pnl = realized_pnl + $6,
            status = CASE WHEN $7::timestamptz IS NULL THEN status ELSE 'CLOSED' END,
            closed_at = COALESCE($7::timestamptz, closed_at)
      WHERE id = $1
      RETURNING ${COLUMNS}`,
    [id, quantity, turnover, charges, grossPnl, netPnl, closeAt],
  );
  return rows[0];
}

/**
 * Date filters follow the lifecycle column the tab is showing: CLOSED
 * positions filter on closed_at, OPEN (and the mixed "all" view) on opened_at.
 */
function buildFilter({ userId, status, from, to, instrumentId }) {
  const values = [];
  const clauses = [];
  const dateColumn = status === 'CLOSED' ? 'p.closed_at' : 'p.opened_at';

  if (userId) {
    values.push(userId);
    clauses.push(`p.user_id = $${values.length}`);
  }
  if (status) {
    values.push(status);
    clauses.push(`p.status = $${values.length}`);
  }
  if (instrumentId) {
    values.push(instrumentId);
    clauses.push(`p.instrument_id = $${values.length}`);
  }
  if (from) {
    values.push(from);
    clauses.push(`${dateColumn} >= $${values.length}::date`);
  }
  if (to) {
    values.push(to);
    clauses.push(`${dateColumn} < ($${values.length}::date + INTERVAL '1 day')`);
  }

  return { where: clauses.length ? `WHERE ${clauses.join(' AND ')}` : '', values };
}

export async function list(
  {
    userId,
    status = null,
    from = null,
    to = null,
    instrumentId = null,
    sort = 'openedAt',
    order = 'desc',
    limit,
    offset,
  },
  client = pool,
) {
  const { where, values } = buildFilter({ userId, status, from, to, instrumentId });
  values.push(limit, offset);

  const sortSql = SORT_SQL[sort] ?? SORT_SQL.openedAt;
  const direction = order === 'asc' ? 'ASC' : 'DESC';

  const { rows } = await client.query(
    // p.* keeps the join unambiguous (instruments also has id/name columns).
    `SELECT p.*, i.symbol, i.exchange, i.name, i.sector, i.currency, i.logo_url,
            ${HOLDING_DAYS_SQL}
       FROM positions p
       JOIN instruments i ON i.id = p.instrument_id
      ${where}
      ORDER BY ${sortSql} ${direction} NULLS LAST, p.id DESC
      LIMIT $${values.length - 1} OFFSET $${values.length}`,
    values,
  );
  return rows;
}

export async function count(
  { userId, status = null, from = null, to = null, instrumentId = null },
  client = pool,
) {
  const { where, values } = buildFilter({ userId, status, from, to, instrumentId });
  const { rows } = await client.query(
    `SELECT count(*)::int AS total FROM positions p ${where}`,
    values,
  );
  return rows[0]?.total ?? 0;
}

/** Lifecycle totals for the Positions summary strip (aggregates only). */
export async function summaryForUser(userId, client = pool) {
  const { rows } = await client.query(
    `SELECT
       count(*) FILTER (WHERE status = 'OPEN')::int AS open_count,
       count(*) FILTER (WHERE status = 'CLOSED')::int AS closed_count,
       count(*) FILTER (WHERE status = 'CLOSED' AND realized_pnl > 0)::int AS closed_winners,
       count(*) FILTER (WHERE status = 'CLOSED' AND realized_pnl < 0)::int AS closed_losers,
       count(*) FILTER (WHERE status = 'CLOSED' AND realized_pnl = 0)::int AS closed_breakeven,
       COALESCE(sum(realized_pnl), 0) AS total_realized_pnl,
       ROUND(AVG(
         CASE WHEN status = 'CLOSED'
              THEN EXTRACT(EPOCH FROM (closed_at - opened_at)) / 86400.0
         END
       )::numeric, 1)::float8 AS avg_holding_days
     FROM positions
     WHERE user_id = $1`,
    [userId],
  );
  return rows[0];
}

/** The single best (or worst) closed position by net realised P&L. */
export async function bestClosedForUser(userId, direction, client = pool) {
  const order = direction === 'worst' ? 'ASC' : 'DESC';
  const { rows } = await client.query(
    `SELECT p.*, i.symbol, i.exchange, i.name, i.logo_url
       FROM positions p
       JOIN instruments i ON i.id = p.instrument_id
      WHERE p.user_id = $1 AND p.status = 'CLOSED'
      ORDER BY p.realized_pnl ${order}, p.closed_at ${order}, p.id
      LIMIT 1`,
    [userId],
  );
  return rows[0] ?? null;
}
