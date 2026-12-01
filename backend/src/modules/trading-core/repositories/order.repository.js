import { pool } from '../db/pool.js';

/**
 * Orders repository. All order SQL lives here; no other module writes orders.
 *
 * Lock order note: every function that locks an order takes the `orders` lock
 * FIRST (see the project-wide lock order orders -> wallets -> holdings).
 */
const COLUMNS = `id, user_id, instrument_id, side, order_type, quantity, limit_price,
  status, status_reason, reserved_amount, reserved_quantity, reservation_state,
  client_order_id, placed_at, valid_until, executed_at, cancelled_at, rejected_at,
  created_at, updated_at`;

export async function insert(order, client = pool) {
  const { rows } = await client.query(
    `INSERT INTO orders (
       user_id, instrument_id, side, order_type, quantity, limit_price,
       status, status_reason, reserved_amount, reserved_quantity, reservation_state,
       client_order_id, placed_at, valid_until, executed_at, cancelled_at, rejected_at
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
     RETURNING ${COLUMNS}`,
    [
      order.userId,
      order.instrumentId,
      order.side,
      order.orderType,
      order.quantity,
      order.limitPrice ?? null,
      order.status ?? 'PENDING',
      order.statusReason ?? null,
      order.reservedAmount ?? '0.0000',
      order.reservedQuantity ?? 0,
      order.reservationState ?? 'NONE',
      order.clientOrderId,
      order.placedAt,
      order.validUntil,
      order.executedAt ?? null,
      order.cancelledAt ?? null,
      order.rejectedAt ?? null,
    ],
  );
  return rows[0];
}

export async function findById(id, client = pool) {
  const { rows } = await client.query(`SELECT ${COLUMNS} FROM orders WHERE id = $1`, [id]);
  return rows[0] ?? null;
}

export async function findByIdForUpdate(id, client = pool) {
  const { rows } = await client.query(`SELECT ${COLUMNS} FROM orders WHERE id = $1 FOR UPDATE`, [
    id,
  ]);
  return rows[0] ?? null;
}

export async function findByIdForUser(id, userId, client = pool) {
  const { rows } = await client.query(
    `SELECT ${COLUMNS} FROM orders WHERE id = $1 AND user_id = $2`,
    [id, userId],
  );
  return rows[0] ?? null;
}

export async function findByClientOrderId(userId, clientOrderId, client = pool) {
  const { rows } = await client.query(
    `SELECT ${COLUMNS} FROM orders WHERE user_id = $1 AND client_order_id = $2`,
    [userId, clientOrderId],
  );
  return rows[0] ?? null;
}

/** Moves a PENDING order to its terminal status. The trigger enforces legality. */
export async function updateStatus(
  id,
  {
    status,
    statusReason = null,
    reservationState,
    executedAt = null,
    cancelledAt = null,
    rejectedAt = null,
  },
  client = pool,
) {
  const { rows } = await client.query(
    `UPDATE orders
        SET status = $2,
            status_reason = $3,
            reservation_state = $4,
            executed_at = $5,
            cancelled_at = $6,
            rejected_at = $7
      WHERE id = $1
      RETURNING ${COLUMNS}`,
    [id, status, statusReason, reservationState, executedAt, cancelledAt, rejectedAt],
  );
  return rows[0] ?? null;
}

function buildFilter({
  userId = null,
  status = null,
  side = null,
  instrumentId = null,
  from = null,
  to = null,
}) {
  const values = [];
  const clauses = [];

  if (userId) {
    values.push(userId);
    clauses.push(`user_id = $${values.length}`);
  }
  if (status) {
    // A single status keeps the equality form; a comma-filtered list becomes an
    // ANY() over text so an enum cast is never needed here.
    const statuses = Array.isArray(status) ? status : [status];
    if (statuses.length === 1) {
      values.push(statuses[0]);
      clauses.push(`status = $${values.length}`);
    } else if (statuses.length > 1) {
      values.push(statuses);
      clauses.push(`status::text = ANY($${values.length}::text[])`);
    }
  }
  if (side) {
    values.push(side);
    clauses.push(`side = $${values.length}`);
  }
  if (instrumentId) {
    values.push(instrumentId);
    clauses.push(`instrument_id = $${values.length}`);
  }
  if (from) {
    values.push(from);
    clauses.push(`placed_at >= $${values.length}::date`);
  }
  if (to) {
    values.push(to);
    clauses.push(`placed_at < ($${values.length}::date + INTERVAL '1 day')`);
  }

  return { where: clauses.length ? `WHERE ${clauses.join(' AND ')}` : '', values };
}

export async function list(
  {
    userId = null,
    status = null,
    side = null,
    instrumentId = null,
    from = null,
    to = null,
    order = 'desc',
    limit,
    offset,
  },
  client = pool,
) {
  const { where, values } = buildFilter({ userId, status, side, instrumentId, from, to });
  const direction = order === 'asc' ? 'ASC' : 'DESC';
  values.push(limit, offset);

  const { rows } = await client.query(
    `SELECT ${COLUMNS}
       FROM orders
      ${where}
      ORDER BY placed_at ${direction}, id ${direction}
      LIMIT $${values.length - 1} OFFSET $${values.length}`,
    values,
  );
  return rows;
}

export async function count(
  { userId = null, status = null, side = null, instrumentId = null, from = null, to = null },
  client = pool,
) {
  const { where, values } = buildFilter({ userId, status, side, instrumentId, from, to });
  const { rows } = await client.query(`SELECT count(*)::int AS total FROM orders ${where}`, values);
  return rows[0]?.total ?? 0;
}

export async function countPendingForUser(userId, client = pool) {
  const { rows } = await client.query(
    "SELECT count(*)::int AS total FROM orders WHERE user_id = $1 AND status = 'PENDING'",
    [userId],
  );
  return rows[0]?.total ?? 0;
}

/** Distinct instruments with a pending order — one batched quote call per run. */
export async function findPendingInstrumentIds(limit = 500, client = pool) {
  const { rows } = await client.query(
    `SELECT instrument_id
       FROM orders
      WHERE status = 'PENDING'
      GROUP BY instrument_id
      LIMIT $1`,
    [limit],
  );
  return rows.map((row) => row.instrument_id);
}

/**
 * The next batch of pending orders (ids only), so one matching run is bounded
 * and its instrument set can be quoted in a single provider call.
 */
export async function listPendingBatch(limit, client = pool) {
  const { rows } = await client.query(
    `SELECT id, instrument_id
       FROM orders
      WHERE status = 'PENDING'
      ORDER BY placed_at, id
      LIMIT $1`,
    [limit],
  );
  return rows;
}

/**
 * Claims one pending order for execution inside the caller's transaction.
 * SKIP LOCKED means two workers never process the same order.
 */
export async function claimPendingById(id, client = pool) {
  const { rows } = await client.query(
    `SELECT ${COLUMNS}
       FROM orders
      WHERE id = $1 AND status = 'PENDING'
      FOR UPDATE SKIP LOCKED`,
    [id],
  );
  return rows[0] ?? null;
}

/** Pending orders whose validity window has closed (ids only). */
export async function findExpired(limit, client = pool) {
  const { rows } = await client.query(
    `SELECT id
       FROM orders
      WHERE status = 'PENDING' AND valid_until <= now()
      ORDER BY valid_until, id
      LIMIT $1`,
    [limit],
  );
  return rows.map((row) => row.id);
}

export async function claimExpired(id, client = pool) {
  const { rows } = await client.query(
    `SELECT ${COLUMNS}
       FROM orders
      WHERE id = $1 AND status = 'PENDING' AND valid_until <= now()
      FOR UPDATE SKIP LOCKED`,
    [id],
  );
  return rows[0] ?? null;
}

/** Admin monitoring: platform-wide counts by status. */
export async function countByStatus(client = pool) {
  const { rows } = await client.query(
    `SELECT status::text AS status, count(*)::int AS count
       FROM orders
      GROUP BY status`,
  );
  return rows;
}

export async function tradingStats({ since }, client = pool) {
  const { rows } = await client.query(
    `SELECT
       (SELECT count(*)::int FROM orders WHERE status = 'PENDING') AS pending_orders,
       (SELECT count(*)::int FROM trades WHERE executed_at >= $1) AS trades_today,
       (SELECT COALESCE(sum(turnover), 0) FROM trades WHERE executed_at >= $1) AS turnover_today,
       (SELECT count(DISTINCT user_id)::int FROM trades WHERE executed_at >= $1) AS active_traders`,
    [since],
  );
  return rows[0];
}
