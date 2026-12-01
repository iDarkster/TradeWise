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
let otherUserId: string;
let instrumentId: string;

async function createWatchlist(owner: string, name: string, isDefault = false): Promise<string> {
  const result = await db().query<{ id: string }>(
    `INSERT INTO watchlists (user_id, name, is_default) VALUES ($1, $2, $3) RETURNING id`,
    [owner, name, isDefault],
  );
  const row = result.rows[0];
  if (row === undefined) throw new Error("watchlist insert returned no row");
  return row.id;
}

describe("watchlists", () => {
  beforeAll(ensureTradingSchema);
  beforeEach(async () => {
    await resetTradingData();
    userId = await createUser();
    otherUserId = await createUser();
    instrumentId = await createInstrument();
  });
  afterAll(async () => {
    await resetTradingData();
    await deleteUsers([userId, otherUserId]);
    await closeDb();
  });

  it("treats names case-insensitively through CITEXT", async () => {
    await createWatchlist(userId, "Stocks");
    const error = await sqlError(
      `INSERT INTO watchlists (user_id, name) VALUES ($1, 'stocks')`,
      [userId],
    );
    expect(error.code).toBe("23505");
  });

  it("allows the same name for different users", async () => {
    await createWatchlist(userId, "Stocks");
    const other = await createWatchlist(otherUserId, "Stocks");
    expect(other).toBeTruthy();
  });

  it("allows at most one default list per user", async () => {
    await createWatchlist(userId, "My Watchlist", true);
    const error = await sqlError(
      `INSERT INTO watchlists (user_id, name, is_default) VALUES ($1, 'Second', true)`,
      [userId],
    );
    expect(error.code).toBe("23505");
    expect(error.message).toContain("watchlists_one_default_idx");
  });

  it("rejects a name with surrounding whitespace or an empty name", async () => {
    const padded = await sqlError(
      `INSERT INTO watchlists (user_id, name) VALUES ($1, ' padded ')`,
      [userId],
    );
    expect(padded.code).toBe("23514");

    const empty = await sqlError(`INSERT INTO watchlists (user_id, name) VALUES ($1, '')`, [userId]);
    expect(empty.code).toBe("23514");
  });

  it("stores each instrument once per list", async () => {
    const watchlistId = await createWatchlist(userId, "Stocks");
    const insert = `INSERT INTO watchlist_items (watchlist_id, instrument_id) VALUES ($1, $2)`;
    await db().query(insert, [watchlistId, instrumentId]);
    const error = await sqlError(insert, [watchlistId, instrumentId]);
    expect(error.code).toBe("23505");
  });

  it("cascades items when the watchlist is deleted", async () => {
    const watchlistId = await createWatchlist(userId, "Stocks");
    await db().query(`INSERT INTO watchlist_items (watchlist_id, instrument_id) VALUES ($1, $2)`, [
      watchlistId,
      instrumentId,
    ]);

    await db().query(`DELETE FROM watchlists WHERE id = $1`, [watchlistId]);
    const items = await db().query<{ count: string }>(
      `SELECT count(*)::text AS count FROM watchlist_items WHERE watchlist_id = $1`,
      [watchlistId],
    );
    expect(items.rows[0]?.count).toBe("0");
  });

  it("refuses to delete a user that still owns a watchlist", async () => {
    await createWatchlist(userId, "Stocks");
    const error = await sqlError(`DELETE FROM public."User" WHERE id = $1`, [userId]);
    expect(error.code).toBe("23503");
  });
});
