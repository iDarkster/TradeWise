import { pool } from '../db/pool.js';

/**
 * Reconciliation SQL (Part E2). Every check is one query — no JS loops over the
 * data — and only ids/amounts are reported, never user details.
 */

export async function countHoldings(client = pool) {
  const { rows } = await client.query('SELECT count(*)::int AS count FROM holdings');
  return rows[0].count;
}

export async function countOrders(client = pool) {
  const { rows } = await client.query('SELECT count(*)::int AS count FROM orders');
  return rows[0].count;
}

export async function countTrades(client = pool) {
  const { rows } = await client.query('SELECT count(*)::int AS count FROM trades');
  return rows[0].count;
}

/** 1a. Stored holding columns differ from the sum of ledger deltas. */
export async function findHoldingSumMismatches(client = pool) {
  const { rows } = await client.query(
    `SELECT h.id AS holding_id,
            h.quantity, h.reserved_quantity, h.invested_amount, h.buy_charges_basis,
            COALESCE(SUM(t.quantity_delta), 0) AS ledger_quantity,
            COALESCE(SUM(t.reserved_quantity_delta), 0) AS ledger_reserved,
            COALESCE(SUM(t.invested_delta), 0) AS ledger_invested,
            COALESCE(SUM(t.buy_charges_delta), 0) AS ledger_buy_charges
       FROM holdings h
       LEFT JOIN holding_transactions t ON t.holding_id = h.id
      GROUP BY h.id
     HAVING h.quantity <> COALESCE(SUM(t.quantity_delta), 0)
         OR h.reserved_quantity <> COALESCE(SUM(t.reserved_quantity_delta), 0)
         OR h.invested_amount <> COALESCE(SUM(t.invested_delta), 0)
         OR h.buy_charges_basis <> COALESCE(SUM(t.buy_charges_delta), 0)
      ORDER BY h.id`,
  );
  return rows;
}

/** 1b. The holding ledger is not a continuous chain. */
export async function findHoldingChainBreaks(client = pool) {
  const { rows } = await client.query(
    `WITH chain AS (
       SELECT id, holding_id,
              quantity_delta, reserved_quantity_delta, invested_delta, buy_charges_delta,
              quantity_after, reserved_quantity_after, invested_after, buy_charges_after,
              COALESCE(LAG(quantity_after) OVER w, 0) AS prev_quantity,
              COALESCE(LAG(reserved_quantity_after) OVER w, 0) AS prev_reserved,
              COALESCE(LAG(invested_after) OVER w, 0) AS prev_invested,
              COALESCE(LAG(buy_charges_after) OVER w, 0) AS prev_buy_charges
         FROM holding_transactions
       WINDOW w AS (PARTITION BY holding_id ORDER BY created_at, id)
     )
     SELECT id, holding_id,
            quantity_after, prev_quantity, quantity_delta,
            reserved_quantity_after, prev_reserved, reserved_quantity_delta,
            invested_after, prev_invested, invested_delta,
            buy_charges_after, prev_buy_charges, buy_charges_delta
       FROM chain
      WHERE prev_quantity + quantity_delta <> quantity_after
         OR prev_reserved + reserved_quantity_delta <> reserved_quantity_after
         OR prev_invested + invested_delta <> invested_after
         OR prev_buy_charges + buy_charges_delta <> buy_charges_after
      ORDER BY holding_id, id`,
  );
  return rows;
}

/** 2. Wallet reserved balance vs live BUY reservations. */
export async function findWalletReservationMismatches(client = pool) {
  const { rows } = await client.query(
    `SELECT w.id AS wallet_id, w.user_id, w.reserved_balance,
            COALESCE(SUM(o.reserved_amount), 0) AS order_reserved
       FROM wallets w
       LEFT JOIN orders o
         ON o.user_id = w.user_id
        AND o.side = 'BUY'
        AND o.reservation_state = 'HELD'
      GROUP BY w.id, w.user_id
     HAVING w.reserved_balance <> COALESCE(SUM(o.reserved_amount), 0)
      ORDER BY w.id`,
  );
  return rows;
}

/** 3. Holding reserved shares vs live SELL reservations. */
export async function findHoldingReservationMismatches(client = pool) {
  const { rows } = await client.query(
    `SELECT h.id AS holding_id, h.user_id, h.instrument_id, h.reserved_quantity,
            COALESCE(SUM(o.reserved_quantity), 0) AS order_reserved
       FROM holdings h
       LEFT JOIN orders o
         ON o.user_id = h.user_id
        AND o.instrument_id = h.instrument_id
        AND o.side = 'SELL'
        AND o.reservation_state = 'HELD'
      GROUP BY h.id
     HAVING h.reserved_quantity <> COALESCE(SUM(o.reserved_quantity), 0)
      ORDER BY h.id`,
  );
  return rows;
}

/** 4. EXECUTED orders and trades must be one-to-one. */
export async function findExecutionMismatches(client = pool) {
  const { rows } = await client.query(
    `SELECT o.id AS order_id, o.status, t.id AS trade_id
       FROM orders o
       LEFT JOIN trades t ON t.order_id = o.id
      WHERE (o.status = 'EXECUTED' AND t.id IS NULL)
         OR (o.status <> 'EXECUTED' AND t.id IS NOT NULL)
      ORDER BY o.id`,
  );
  return rows;
}

/** 5. A trade's wallet entry must move exactly the trade's net amount. */
export async function findTradeWalletMismatches(client = pool) {
  const { rows } = await client.query(
    `SELECT t.id AS trade_id, t.side, t.net_amount,
            w.available_delta, w.reserved_delta,
            (w.available_delta + w.reserved_delta) AS total_delta
       FROM trades t
       JOIN wallet_transactions w ON w.id = t.wallet_entry_id
      WHERE (t.side = 'BUY'
             AND (w.available_delta + w.reserved_delta) <> -t.net_amount)
         OR (t.side = 'SELL'
             AND (w.available_delta + w.reserved_delta) <> t.net_amount)
      ORDER BY t.id`,
  );
  return rows;
}

/** 6. invested_amount == sum(BUY turnover) - sum(SELL cost basis). */
export async function findInvestedBasisMismatches(client = pool) {
  const { rows } = await client.query(
    `SELECT h.id AS holding_id, h.user_id, h.instrument_id, h.invested_amount,
            COALESCE(SUM(CASE WHEN t.side = 'BUY' THEN t.turnover ELSE -t.cost_basis END), 0)
              AS expected_invested
       FROM holdings h
       LEFT JOIN trades t
         ON t.user_id = h.user_id AND t.instrument_id = h.instrument_id
      GROUP BY h.id
     HAVING h.invested_amount <>
            COALESCE(SUM(CASE WHEN t.side = 'BUY' THEN t.turnover ELSE -t.cost_basis END), 0)
      ORDER BY h.id`,
  );
  return rows;
}

/** 7a. OPEN/CLOSED positions must agree with holdings and current_position_id. */
export async function findPositionBalanceMismatches(client = pool) {
  const { rows } = await client.query(
    `SELECT p.id AS position_id, p.status, p.bought_quantity, p.sold_quantity,
            h.id AS holding_id, h.quantity AS holding_quantity,
            h.current_position_id
       FROM positions p
       LEFT JOIN holdings h
         ON h.user_id = p.user_id AND h.instrument_id = p.instrument_id
      WHERE (p.status = 'OPEN'
             AND (h.id IS NULL OR h.quantity = 0 OR h.current_position_id IS DISTINCT FROM p.id))
         OR (p.status = 'CLOSED'
             AND (p.bought_quantity <> p.sold_quantity OR h.current_position_id = p.id))
      ORDER BY p.id`,
  );
  return rows;
}

/** 7b. position.realized_pnl == sum(net_pnl of its SELL trades). */
export async function findPositionPnlMismatches(client = pool) {
  const { rows } = await client.query(
    `SELECT p.id AS position_id, p.realized_pnl,
            COALESCE(SUM(t.net_pnl), 0) AS trade_pnl
       FROM positions p
       LEFT JOIN trades t ON t.position_id = p.id AND t.side = 'SELL'
      GROUP BY p.id
     HAVING p.realized_pnl <> COALESCE(SUM(t.net_pnl), 0)
      ORDER BY p.id`,
  );
  return rows;
}

/**
 * 8. For fully closed round trips, the sum of net P&L must equal the actual
 * wallet delta produced by those trades. This is the invariant that ties the
 * two ledgers together.
 */
export async function findClosedPnlWalletMismatches(client = pool) {
  const { rows } = await client.query(
    `WITH closed AS (
       SELECT p.id, p.user_id
         FROM positions p
        WHERE p.status = 'CLOSED'
     ),
     trade_pnl AS (
       SELECT c.user_id, COALESCE(SUM(t.net_pnl), 0) AS pnl
         FROM closed c
         JOIN trades t ON t.position_id = c.id
        GROUP BY c.user_id
     ),
     wallet_delta AS (
       SELECT c.user_id,
              COALESCE(SUM(w.available_delta + w.reserved_delta), 0) AS delta
         FROM closed c
         JOIN trades t ON t.position_id = c.id
         JOIN wallet_transactions w ON w.id = t.wallet_entry_id
        GROUP BY c.user_id
     )
     SELECT tp.user_id, tp.pnl, wd.delta
       FROM trade_pnl tp
       JOIN wallet_delta wd ON wd.user_id = tp.user_id
      WHERE tp.pnl <> wd.delta
      ORDER BY tp.user_id`,
  );
  return rows;
}

/**
 * 10. Net-worth identity: netWorth - startingCapital == totalPnlAfterCharges.
 *
 *   netWorth           = wallet total + current value of priced holdings
 *   totalPnlAfterCharges = realised + unrealised - buy charges on held shares
 *
 * Users with a held instrument that has no cached quote are skipped: their
 * valuation is incomplete, so a mismatch would be meaningless. Returns the
 * mismatches plus how many users were checked/skipped for reporting.
 */
export async function findNetWorthInvariantMismatches(client = pool) {
  const { rows } = await client.query(
    `WITH per_user AS (
       SELECT w.user_id,
              w.total_balance AS wallet_total,
              COALESCE((
                SELECT SUM(t.available_delta + t.reserved_delta)
                  FROM wallet_transactions t
                 WHERE t.wallet_id = w.id
                   AND t.entry_type IN ('INITIAL_CREDIT', 'ADMIN_CREDIT', 'ADMIN_DEBIT')
              ), 0) AS starting_capital,
              COALESCE((
                SELECT SUM(h.invested_amount) FROM holdings h
                 WHERE h.user_id = w.user_id AND h.quantity > 0
              ), 0) AS invested_amount,
              COALESCE((
                SELECT SUM(h.buy_charges_basis) FROM holdings h
                 WHERE h.user_id = w.user_id
              ), 0) AS buy_charges_basis,
              COALESCE((
                SELECT SUM(h.quantity * q.price)
                  FROM holdings h
                  JOIN market_quotes q ON q.instrument_id = h.instrument_id
                 WHERE h.user_id = w.user_id AND h.quantity > 0
              ), 0) AS current_value,
              COALESCE((
                SELECT SUM(t.net_pnl) FROM trades t WHERE t.user_id = w.user_id
              ), 0) AS realized_pnl,
              (SELECT COUNT(*)
                 FROM holdings h
                 LEFT JOIN market_quotes q ON q.instrument_id = h.instrument_id
                WHERE h.user_id = w.user_id AND h.quantity > 0 AND q.price IS NULL
              )::int AS missing_quotes
         FROM wallets w
     )
     SELECT user_id, wallet_total, starting_capital, invested_amount,
            buy_charges_basis, current_value, realized_pnl,
            (wallet_total + current_value) - starting_capital AS net_worth_delta,
            realized_pnl + (current_value - invested_amount) - buy_charges_basis
              AS total_pnl_after_charges
       FROM per_user
      WHERE missing_quotes = 0
        AND (wallet_total + current_value) - starting_capital <>
            realized_pnl + (current_value - invested_amount) - buy_charges_basis
      ORDER BY user_id`,
  );

  const counted = await client.query(
    `SELECT
       count(*) FILTER (WHERE missing_quotes = 0)::int AS checked,
       count(*) FILTER (WHERE missing_quotes > 0)::int AS skipped
     FROM (
       SELECT (SELECT COUNT(*)
                 FROM holdings h
                 LEFT JOIN market_quotes q ON q.instrument_id = h.instrument_id
                WHERE h.user_id = w.user_id AND h.quantity > 0 AND q.price IS NULL
              )::int AS missing_quotes
         FROM wallets w
     ) AS flags`,
  );

  return {
    rows,
    checked: counted.rows[0]?.checked ?? 0,
    skipped: counted.rows[0]?.skipped ?? 0,
  };
}

/** 9. Reservation state must always match the order status. */
export async function findReservationStateMismatches(client = pool) {
  const { rows } = await client.query(
    `SELECT id AS order_id, status, reservation_state
       FROM orders
      WHERE (status = 'PENDING' AND reservation_state <> 'HELD')
         OR (status <> 'PENDING' AND reservation_state = 'HELD')
      ORDER BY id`,
  );
  return rows;
}
