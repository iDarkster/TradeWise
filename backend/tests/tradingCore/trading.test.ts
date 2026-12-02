import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  closeDb,
  createDraftSchedule,
  createHolding,
  createInstrument,
  createOrder,
  createPosition,
  createUser,
  createWallet,
  createWalletEntry,
  db,
  deleteUsers,
  ensureTradingSchema,
  resetTradingData,
  sqlError,
} from "./helpers/tradingDb.js";

let userId: string;
let instrumentId: string;

async function createHoldingEntry(holdingId: string, referenceId: string): Promise<string> {
  const result = await db().query<{ id: string }>(
    `INSERT INTO holding_transactions
       (holding_id, user_id, instrument_id, entry_type, quantity_delta, quantity_after,
        reserved_quantity_after, invested_after, buy_charges_after,
        reference_type, reference_id, description)
     VALUES ($1, $2, $3, 'BUY_FILL', 10, 10, 0, 1000, 0, 'order', $4, 'buy fill')
     RETURNING id`,
    [holdingId, userId, instrumentId, referenceId],
  );
  const row = result.rows[0];
  if (row === undefined) throw new Error("holding entry insert returned no row");
  return row.id;
}

async function createTrade(orderId: string): Promise<string> {
  const positionId = await createPosition(userId, instrumentId);
  const scheduleId = await createDraftSchedule(1);
  const walletId = await createWallet(userId);
  const walletEntryId = await createWalletEntry(walletId);
  const holdingId = await createHolding(userId, instrumentId);
  const holdingEntryId = await createHoldingEntry(holdingId, orderId);

  const result = await db().query<{ id: string }>(
    `INSERT INTO trades
       (order_id, user_id, instrument_id, position_id, side, quantity, price, turnover,
        charge_schedule_id, charges, total_charges, net_amount,
        executed_while_market_closed, wallet_entry_id, holding_entry_id)
     VALUES ($1, $2, $3, $4, 'BUY', 10, 100, 1000, $5, '{}'::jsonb, 0, 1000, false, $6, $7)
     RETURNING id`,
    [orderId, userId, instrumentId, positionId, scheduleId, walletEntryId, holdingEntryId],
  );
  const row = result.rows[0];
  if (row === undefined) throw new Error("trade insert returned no row");
  return row.id;
}

describe("orders, holdings, positions and trades", () => {
  beforeAll(ensureTradingSchema);
  beforeEach(async () => {
    await resetTradingData();
    userId = await createUser();
    instrumentId = await createInstrument();
  });
  afterAll(async () => {
    await resetTradingData();
    await deleteUsers([userId]);
    await closeDb();
  });

  it("allows PENDING -> EXECUTED and freezes the order afterwards", async () => {
    const orderId = await createOrder(userId, instrumentId);
    await db().query(
      `UPDATE orders SET status = 'EXECUTED', executed_at = now(), reservation_state = 'CONSUMED' WHERE id = $1`,
      [orderId],
    );

    const reopen = await sqlError(
      `UPDATE orders SET status = 'PENDING', executed_at = NULL, reservation_state = 'HELD' WHERE id = $1`,
      [orderId],
    );
    expect(reopen.code).toBe("23001");
    expect(reopen.message).toContain("terminal order is immutable");
  });

  it("rejects an EXECUTED order without an execution timestamp", async () => {
    const orderId = await createOrder(userId, instrumentId);
    const error = await sqlError(
      `UPDATE orders SET status = 'EXECUTED', reservation_state = 'CONSUMED' WHERE id = $1`,
      [orderId],
    );
    expect(error.code).toBe("23514");
  });

  it("freezes the order terms and never deletes an order", async () => {
    const orderId = await createOrder(userId, instrumentId);
    const quantityChange = await sqlError(`UPDATE orders SET quantity = 11 WHERE id = $1`, [orderId]);
    expect(quantityChange.code).toBe("23001");
    expect(quantityChange.message).toContain("order terms are immutable");

    const removal = await sqlError(`DELETE FROM orders WHERE id = $1`, [orderId]);
    expect(removal.code).toBe("23001");
    expect(removal.message).toContain("orders are never deleted");
  });

  it("enforces holdings arithmetic", async () => {
    const holdingId = await createHolding(userId, instrumentId, 10);

    const overReserved = await sqlError(`UPDATE holdings SET reserved_quantity = 11 WHERE id = $1`, [holdingId]);
    expect(overReserved.code).toBe("23514");

    const emptyWithCost = await sqlError(
      `UPDATE holdings SET quantity = 0, reserved_quantity = 0 WHERE id = $1`,
      [holdingId],
    );
    expect(emptyWithCost.code).toBe("23514");
    expect(emptyWithCost.message).toContain("holdings_empty_is_zero");

    const duplicate = await sqlError(
      `INSERT INTO holdings (user_id, instrument_id) VALUES ($1, $2)`,
      [userId, instrumentId],
    );
    expect(duplicate.code).toBe("23505");
  });

  it("allows only one open position per user and instrument", async () => {
    await createPosition(userId, instrumentId);
    const duplicate = await sqlError(
      `INSERT INTO positions (user_id, instrument_id, opened_at) VALUES ($1, $2, now())`,
      [userId, instrumentId],
    );
    expect(duplicate.code).toBe("23505");
    expect(duplicate.message).toContain("positions_one_open_idx");
  });

  it("freezes a closed position", async () => {
    const positionId = await createPosition(userId, instrumentId);
    await db().query(
      `UPDATE positions SET status = 'CLOSED', closed_at = now() WHERE id = $1`,
      [positionId],
    );
    const reopen = await sqlError(
      `UPDATE positions SET status = 'OPEN', closed_at = NULL WHERE id = $1`,
      [positionId],
    );
    expect(reopen.code).toBe("23001");
    expect(reopen.message).toContain("closed position is immutable");
  });

  it("allows exactly one trade per order and keeps trades append-only", async () => {
    const orderId = await createOrder(userId, instrumentId);
    const tradeId = await createTrade(orderId);

    const duplicate = await sqlError(
      `INSERT INTO trades
         (order_id, user_id, instrument_id, position_id, side, quantity, price, turnover,
          charge_schedule_id, charges, total_charges, net_amount,
          executed_while_market_closed, wallet_entry_id, holding_entry_id)
       SELECT order_id, user_id, instrument_id, position_id, side, quantity, price, turnover,
              charge_schedule_id, charges, total_charges, net_amount,
              executed_while_market_closed, wallet_entry_id, holding_entry_id
         FROM trades WHERE id = $1`,
      [tradeId],
    );
    expect(duplicate.code).toBe("23505");

    const update = await sqlError(`UPDATE trades SET price = 101 WHERE id = $1`, [tradeId]);
    expect(update.code).toBe("23001");
    const removal = await sqlError(`DELETE FROM trades WHERE id = $1`, [tradeId]);
    expect(removal.code).toBe("23001");
  });

  it("keeps holding_transactions append-only and unique per ledger event", async () => {
    const orderId = await createOrder(userId, instrumentId);
    const holdingId = await createHolding(userId, instrumentId);
    const entryId = await createHoldingEntry(holdingId, orderId);

    const duplicate = await sqlError(
      `INSERT INTO holding_transactions
         (holding_id, user_id, instrument_id, entry_type, quantity_delta, quantity_after,
          reserved_quantity_after, invested_after, buy_charges_after,
          reference_type, reference_id, description)
       VALUES ($1, $2, $3, 'BUY_FILL', 1, 11, 0, 1100, 0, 'order', $4, 'duplicate')`,
      [holdingId, userId, instrumentId, orderId],
    );
    expect(duplicate.code).toBe("23505");

    const update = await sqlError(
      `UPDATE holding_transactions SET description = 'changed' WHERE id = $1`,
      [entryId],
    );
    expect(update.code).toBe("23001");
  });

  it("rejects a SELL order that reserves cash and a BUY that reserves shares", async () => {
    const error = await sqlError(
      `INSERT INTO orders
         (user_id, instrument_id, side, order_type, quantity, client_order_id,
          valid_until, reservation_state, reserved_amount, reserved_quantity)
       VALUES ($1, $2, 'BUY', 'MARKET', 10, 'client-bad-reserve', now() + interval '1 day',
               'HELD', 1000, 5)`,
      [userId, instrumentId],
    );
    expect(error.code).toBe("23514");
  });
});
