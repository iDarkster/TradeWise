import { spawn } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Pool, type PoolClient } from "pg";
import { TRADING_SEARCH_PATH } from "../../../src/modules/trading-core/db/searchPath.js";

/**
 * Helpers for the trading-schema database tests.
 *
 * The suite talks to the schema with raw SQL on purpose: the invariants under
 * test (CHECK constraints, append-only triggers, partial indexes, generated
 * columns) are database behaviour, so going through an ORM would hide them.
 */

const BACKEND_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

let pool: Pool | undefined;
let schemaReady: Promise<void> | undefined;

export function db(): Pool {
  if (pool === undefined) {
    const connectionString = process.env.DATABASE_URL;
    if (connectionString === undefined) {
      throw new Error("DATABASE_URL is not set; source .env.test before running the suite.");
    }
    pool = new Pool({
      connectionString,
      options: `-c search_path=${TRADING_SEARCH_PATH}`,
      max: 4,
    });
  }
  return pool;
}

export async function closeDb(): Promise<void> {
  if (pool !== undefined) {
    await pool.end();
    pool = undefined;
  }
}

function runMigrate(args: string[], databaseUrl?: string): Promise<string> {
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn("npx", ["tsx", "src/scripts/tradingMigrate.ts", ...args], {
      cwd: BACKEND_ROOT,
      env: databaseUrl === undefined ? process.env : { ...process.env, DATABASE_URL: databaseUrl },
    });
    let output = "";
    child.stdout.on("data", (chunk: Buffer) => {
      output += chunk.toString();
    });
    child.stderr.on("data", (chunk: Buffer) => {
      output += chunk.toString();
    });
    child.on("error", rejectPromise);
    child.on("close", (code) => {
      if (code === 0) resolvePromise(output);
      else rejectPromise(new Error(`tradingMigrate ${args.join(" ")} failed:\n${output}`));
    });
  });
}

/** Applies the trading migrations once per test file (idempotent). */
export function ensureTradingSchema(): Promise<void> {
  schemaReady ??= runMigrate(["up"]).then(() => undefined);
  return schemaReady;
}

/** Runs a callback on one connection with replication triggers disabled. */
async function withReplicaRole<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await db().connect();
  try {
    await client.query("SET session_replication_role = replica");
    return await work(client);
  } finally {
    await client.query("SET session_replication_role = origin").catch(() => undefined);
    client.release();
  }
}

const TRADING_DATA_TABLES = [
  "trading.trades",
  "trading.holding_transactions",
  "trading.orders",
  "trading.holdings",
  "trading.positions",
  "trading.wallet_transactions",
  "trading.wallets",
  "trading.charge_rules",
  "trading.charge_schedules",
  "trading.watchlist_items",
  "trading.watchlists",
  "trading.outbox_events",
  "trading.admin_audit_log",
  "trading.market_quotes",
  "trading.price_history",
  "trading.market_chart_cache",
  "trading.market_sync_log",
  "trading.scheduler_job_status",
  "trading.instruments",
];

/**
 * Empties the trading tables between tests. `platform_settings` keeps its
 * migration seeds; the append-only triggers are bypassed so the fixture data of
 * a failing test cannot poison the next one.
 */
export async function resetTradingData(): Promise<void> {
  await withReplicaRole(async (client) => {
    await client.query(`TRUNCATE ${TRADING_DATA_TABLES.join(", ")} CASCADE`);
  });
}

/** Inserts an account into OLD's public."User" using the real required columns. */
export async function createUser(): Promise<string> {
  const email = `trading-core-${crypto.randomUUID()}@tradewise.test`;
  // OLD generates the uuid in Prisma, so the column has no database default.
  const result = await db().query<{ id: string }>(
    `INSERT INTO public."User" (id, email, "passwordHash", "createdAt", "updatedAt")
     VALUES (gen_random_uuid(), $1, 'not-a-real-hash', now(), now())
     RETURNING id`,
    [email],
  );
  const row = result.rows[0];
  if (row === undefined) throw new Error("user insert returned no row");
  return row.id;
}

export async function deleteUsers(ids: readonly string[]): Promise<void> {
  if (ids.length === 0) return;
  await db().query(`DELETE FROM public."User" WHERE id = ANY($1::uuid[])`, [ids]);
}

export async function createInstrument(symbol?: string): Promise<string> {
  const ticker = symbol ?? `TST${crypto.randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase()}`;
  const result = await db().query<{ id: string }>(
    `INSERT INTO instruments (exchange, symbol, provider_symbol, instrument_type, name)
     VALUES ('NSE', $1::varchar, $1::varchar || '.NS', 'equity', $1::varchar || ' Ltd')
     RETURNING id`,
    [ticker],
  );
  const row = result.rows[0];
  if (row === undefined) throw new Error("instrument insert returned no row");
  return row.id;
}

export async function createWallet(userId: string, balance = "1000000.0000"): Promise<string> {
  const result = await db().query<{ id: string }>(
    `INSERT INTO wallets (user_id, available_balance) VALUES ($1, $2) RETURNING id`,
    [userId, balance],
  );
  const row = result.rows[0];
  if (row === undefined) throw new Error("wallet insert returned no row");
  return row.id;
}

export async function createWalletEntry(walletId: string, availableAfter = "1000.0000"): Promise<string> {
  const result = await db().query<{ id: string }>(
    `INSERT INTO wallet_transactions
       (wallet_id, entry_type, available_delta, reserved_delta, available_after, reserved_after, description)
     VALUES ($1, 'INITIAL_CREDIT', $2, 0, $2, 0, 'fixture credit')
     RETURNING id`,
    [walletId, availableAfter],
  );
  const row = result.rows[0];
  if (row === undefined) throw new Error("wallet entry insert returned no row");
  return row.id;
}

export async function createHolding(userId: string, instrumentId: string, quantity = 10): Promise<string> {
  const result = await db().query<{ id: string }>(
    `INSERT INTO holdings (user_id, instrument_id, quantity, invested_amount)
     VALUES ($1, $2, $3, $3 * 100)
     RETURNING id`,
    [userId, instrumentId, quantity],
  );
  const row = result.rows[0];
  if (row === undefined) throw new Error("holding insert returned no row");
  return row.id;
}

export async function createPosition(userId: string, instrumentId: string): Promise<string> {
  const result = await db().query<{ id: string }>(
    `INSERT INTO positions (user_id, instrument_id, opened_at) VALUES ($1, $2, now()) RETURNING id`,
    [userId, instrumentId],
  );
  const row = result.rows[0];
  if (row === undefined) throw new Error("position insert returned no row");
  return row.id;
}

export async function createOrder(
  userId: string,
  instrumentId: string,
  overrides: { side?: "BUY" | "SELL"; clientOrderId?: string } = {},
): Promise<string> {
  const side = overrides.side ?? "BUY";
  const clientOrderId = overrides.clientOrderId ?? `client-${crypto.randomUUID()}`;
  const result = await db().query<{ id: string }>(
    `INSERT INTO orders
       (user_id, instrument_id, side, order_type, quantity, client_order_id,
        valid_until, reservation_state, reserved_amount, reserved_quantity)
     VALUES ($1, $2, $3, 'MARKET', 10, $4, now() + interval '1 day', 'HELD', $5, $6)
     RETURNING id`,
    [
      userId,
      instrumentId,
      side,
      clientOrderId,
      side === "BUY" ? "1000.0000" : "0",
      side === "SELL" ? 10 : 0,
    ],
  );
  const row = result.rows[0];
  if (row === undefined) throw new Error("order insert returned no row");
  return row.id;
}

export async function createDraftSchedule(version = 1): Promise<string> {
  const result = await db().query<{ id: string }>(
    `INSERT INTO charge_schedules (version, name) VALUES ($1, $2) RETURNING id`,
    [version, `Schedule v${String(version)}`],
  );
  const row = result.rows[0];
  if (row === undefined) throw new Error("schedule insert returned no row");
  return row.id;
}

/** Runs SQL that is expected to fail and returns the PostgreSQL error. */
export async function sqlError(sql: string, params: readonly unknown[] = []): Promise<{ code?: string; message: string }> {
  try {
    await db().query(sql, params as unknown[]);
  } catch (error) {
    return error as { code?: string; message: string };
  }
  throw new Error(`expected the statement to fail: ${sql}`);
}

export function scratchDatabaseUrl(name: string): string {
  const raw = process.env.DATABASE_URL;
  if (raw === undefined) throw new Error("DATABASE_URL is not set");
  const url = new URL(raw);
  url.pathname = `/${name}`;
  url.search = "";
  return url.toString();
}

export function maintenanceDatabaseUrl(): string {
  return scratchDatabaseUrl("postgres");
}

export { runMigrate };
