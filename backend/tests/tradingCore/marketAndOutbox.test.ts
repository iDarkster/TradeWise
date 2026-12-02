import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  closeDb,
  createInstrument,
  createUser,
  db,
  deleteUsers,
  ensureTradingSchema,
  resetTradingData,
  sqlError,
} from "./helpers/tradingDb.js";

let userId: string;
let instrumentId: string;

describe("market data, platform settings and the outbox", () => {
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

  it("keeps (exchange, symbol) unique", async () => {
    const error = await sqlError(
      `INSERT INTO instruments (exchange, symbol, provider_symbol, instrument_type)
       SELECT exchange, symbol, provider_symbol || '-dup', instrument_type FROM instruments WHERE id = $1`,
      [instrumentId],
    );
    expect(error.code).toBe("23505");
  });

  it("never marks an index as tradable", async () => {
    const error = await sqlError(
      `INSERT INTO instruments (exchange, symbol, provider_symbol, instrument_type, is_tradable)
       VALUES ('NSE', 'NIFTY50', '^NSEI', 'index', true)`,
    );
    expect(error.code).toBe("23514");
    expect(error.message).toContain("instruments_index_not_tradable");
  });

  it("requires a positive quote price and one quote per instrument", async () => {
    const negative = await sqlError(
      `INSERT INTO market_quotes (instrument_id, price, provider_time, fetched_at, source)
       VALUES ($1, 0, now(), now(), 'mock')`,
      [instrumentId],
    );
    expect(negative.code).toBe("23514");

    const insert = `INSERT INTO market_quotes (instrument_id, price, provider_time, fetched_at, source)
                    VALUES ($1, 100, now(), now(), 'mock')`;
    await db().query(insert, [instrumentId]);
    const duplicate = await sqlError(insert, [instrumentId]);
    expect(duplicate.code).toBe("23505");
  });

  it("keys price history by instrument and trade date", async () => {
    const insert = `INSERT INTO price_history (instrument_id, trade_date, close, source)
                    VALUES ($1, DATE '2026-11-28', 100, 'mock')`;
    await db().query(insert, [instrumentId]);
    const duplicate = await sqlError(insert, [instrumentId]);
    expect(duplicate.code).toBe("23505");
  });

  it("accepts only the four order events in the outbox", async () => {
    for (const eventType of ["ORDER_PLACED", "ORDER_EXECUTED", "ORDER_REJECTED", "ORDER_CANCELLED"]) {
      await db().query(`INSERT INTO outbox_events (event_type, user_id) VALUES ($1, $2)`, [
        eventType,
        userId,
      ]);
    }
    const error = await sqlError(
      `INSERT INTO outbox_events (event_type) VALUES ('NOTIFICATION_CREATED')`,
    );
    expect(error.code).toBe("23514");
    expect(error.message).toContain("outbox_events_event_type_check");
  });

  it("exposes the retry/backoff columns the consumer contract needs", async () => {
    const columns = await db().query<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns
        WHERE table_schema = 'trading' AND table_name = 'outbox_events'`,
    );
    const names = columns.rows.map((row) => row.column_name);
    expect(names).toEqual(
      expect.arrayContaining(["attempts", "last_error", "next_attempt_at", "failed_at", "processed_at"]),
    );

    const row = await db().query<{ attempts: number; next: string | null }>(
      `INSERT INTO outbox_events (event_type) VALUES ('ORDER_PLACED')
       RETURNING attempts, next_attempt_at::text AS next`,
    );
    expect(row.rows[0]?.attempts).toBe(0);
    expect(row.rows[0]?.next).not.toBeNull();
  });

  it("carries the migration-level platform settings seeds", async () => {
    const settings = await db().query<{ key: string; value: unknown }>(
      `SELECT key, value FROM platform_settings WHERE key IN ('initial_virtual_balance', 'trading_config')`,
    );
    const keys = settings.rows.map((row) => row.key);
    expect(keys).toContain("initial_virtual_balance");
    expect(keys).toContain("trading_config");

    const balance = settings.rows.find((row) => row.key === "initial_virtual_balance");
    expect(balance?.value).toMatchObject({ amount: "1000000.0000", currency: "INR" });
  });
});
