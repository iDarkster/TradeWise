import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  closeDb,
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

describe("wallets and the cash ledger", () => {
  beforeAll(ensureTradingSchema);
  beforeEach(async () => {
    await resetTradingData();
    userId = await createUser();
  });
  afterAll(async () => {
    await resetTradingData();
    await deleteUsers([userId]);
    await closeDb();
  });

  it("refuses a wallet for a user that does not exist", async () => {
    const error = await sqlError(
      `INSERT INTO wallets (user_id) VALUES ('00000000-0000-0000-0000-000000000000')`,
    );
    expect(error.code).toBe("23503");
  });

  it("refuses to delete a user that still has a wallet (RESTRICT)", async () => {
    await createWallet(userId);
    const error = await sqlError(`DELETE FROM public."User" WHERE id = $1`, [userId]);
    expect(error.code).toBe("23503");
  });

  it("rejects a negative balance", async () => {
    const error = await sqlError(
      `INSERT INTO wallets (user_id, available_balance) VALUES ($1, -1)`,
      [userId],
    );
    expect(error.code).toBe("23514");
    expect(error.message).toContain("available_balance");
  });

  it("computes total_balance as a stored generated column", async () => {
    const walletId = await createWallet(userId, "100.0000");
    await db().query(`UPDATE wallets SET reserved_balance = 25.5000 WHERE id = $1`, [walletId]);
    const row = await db().query<{ total: string; attempt: string }>(
      `SELECT total_balance::text AS total FROM wallets WHERE id = $1`,
      [walletId],
    );
    expect(row.rows[0]?.total).toBe("125.5000");

    const generated = await sqlError(`UPDATE wallets SET total_balance = 1 WHERE id = $1`, [walletId]);
    // ERROR 428C9: generated columns cannot be written.
    expect(generated.code).toBe("428C9");
  });

  it("requires a ledger row to move something", async () => {
    const walletId = await createWallet(userId);
    const error = await sqlError(
      `INSERT INTO wallet_transactions
         (wallet_id, entry_type, available_delta, reserved_delta, available_after, reserved_after, description)
       VALUES ($1, 'ADMIN_CREDIT', 0, 0, 10, 0, 'nothing moved')`,
      [walletId],
    );
    expect(error.code).toBe("23514");
  });

  it("enforces one ledger row per wallet and idempotency key", async () => {
    const walletId = await createWallet(userId);
    const insert = `INSERT INTO wallet_transactions
        (wallet_id, entry_type, available_delta, reserved_delta, available_after, reserved_after,
         description, idempotency_key)
      VALUES ($1, 'ORDER_RESERVE', 0, 10, 100, 10, 'reserve', 'key-1')`;
    await db().query(insert, [walletId]);
    const error = await sqlError(insert, [walletId]);
    expect(error.code).toBe("23505");
  });

  it("keeps wallet_transactions append-only", async () => {
    const walletId = await createWallet(userId);
    const entryId = await createWalletEntry(walletId);

    const update = await sqlError(`UPDATE wallet_transactions SET description = 'x' WHERE id = $1`, [entryId]);
    expect(update.code).toBe("23001");
    expect(update.message).toContain("append-only");

    const remove = await sqlError(`DELETE FROM wallet_transactions WHERE id = $1`, [entryId]);
    expect(remove.code).toBe("23001");
  });

  it("keeps the ledger chain consistent with the stored balances", async () => {
    const walletId = await createWallet(userId, "1000.0000");
    await createWalletEntry(walletId, "1000.0000");
    const row = await db().query<{ available: string; reserved: string; ledger: string }>(
      `SELECT w.available_balance::text AS available,
              w.reserved_balance::text AS reserved,
              (SELECT available_after::text FROM wallet_transactions
                WHERE wallet_id = w.id ORDER BY created_at DESC, id DESC LIMIT 1) AS ledger
         FROM wallets w WHERE w.id = $1`,
      [walletId],
    );
    expect(row.rows[0]?.ledger).toBe(row.rows[0]?.available);
  });
});
