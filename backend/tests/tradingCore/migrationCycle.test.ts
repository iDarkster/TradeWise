import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  closeDb,
  maintenanceDatabaseUrl,
  runMigrate,
  scratchDatabaseUrl,
} from "./helpers/tradingDb.js";

/**
 * Proves the trading migrations are reversible on a throwaway database.
 *
 * The host identity tables are stubbed: `public."User"` backs the module's
 * foreign keys and `trading.user_directory` (migration 14) is a read-only view
 * over `public."User"` + `public."Profile"`. Prisma's own schema is not needed
 * to exercise this history.
 */
const SCRATCH_NAME = "tradewise_trading_cycle_test";
const SCRATCH_URL = scratchDatabaseUrl(SCRATCH_NAME);

async function withMaintenance(work: (client: Client) => Promise<void>): Promise<void> {
  const client = new Client({ connectionString: maintenanceDatabaseUrl() });
  await client.connect();
  try {
    await work(client);
  } finally {
    await client.end();
  }
}

async function scratchQuery<T extends Record<string, unknown>>(sql: string): Promise<T[]> {
  const client = new Client({ connectionString: SCRATCH_URL });
  await client.connect();
  try {
    const result = await client.query<T>(sql);
    return result.rows;
  } finally {
    await client.end();
  }
}

async function tradingTableCount(): Promise<number> {
  try {
    const rows = await scratchQuery<{ count: string }>(
      `SELECT count(*)::text AS count FROM pg_tables WHERE schemaname = 'trading'`,
    );
    return Number(rows[0]?.count ?? "0");
  } catch {
    return 0;
  }
}

describe("trading migration up/down/up cycle", () => {
  beforeAll(async () => {
    await withMaintenance(async (client) => {
      await client.query(`DROP DATABASE IF EXISTS ${SCRATCH_NAME} WITH (FORCE)`);
      await client.query(`CREATE DATABASE ${SCRATCH_NAME}`);
    });
    const client = new Client({ connectionString: SCRATCH_URL });
    await client.connect();
    try {
      await client.query(`
        CREATE TABLE public."User" (
          id uuid PRIMARY KEY,
          email text NOT NULL,
          role text NOT NULL DEFAULT 'USER',
          "isActive" boolean NOT NULL DEFAULT true,
          "deletedAt" timestamptz,
          "createdAt" timestamptz NOT NULL DEFAULT now()
        )
      `);
      await client.query(`
        CREATE TABLE public."Profile" (
          "userId" uuid PRIMARY KEY REFERENCES public."User"(id) ON DELETE CASCADE,
          "fullName" text
        )
      `);
    } finally {
      await client.end();
    }
  }, 60_000);

  afterAll(async () => {
    await withMaintenance(async (client) => {
      await client.query(`DROP DATABASE IF EXISTS ${SCRATCH_NAME} WITH (FORCE)`);
    });
    await closeDb();
  }, 60_000);

  it("applies, rolls back completely and re-applies", async () => {
    await runMigrate(["up"], SCRATCH_URL);
    expect(await tradingTableCount()).toBe(21);

    await runMigrate(["down", "all"], SCRATCH_URL);
    // Only the migrator's own bookkeeping table survives a full rollback.
    const remaining = await scratchQuery<{ tablename: string }>(
      `SELECT tablename FROM pg_tables WHERE schemaname = 'trading' ORDER BY 1`,
    );
    expect(remaining.map((row) => row.tablename)).toEqual(["trading_migrations"]);

    const enums = await scratchQuery<{ count: string }>(
      `SELECT count(*)::text AS count FROM pg_type t
         JOIN pg_namespace n ON n.oid = t.typnamespace
        WHERE n.nspname = 'trading' AND t.typtype = 'e'`,
    );
    expect(enums[0]?.count).toBe("0");

    await runMigrate(["up"], SCRATCH_URL);
    expect(await tradingTableCount()).toBe(21);
  }, 120_000);
});
