import { spawn } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeDb, db, ensureTradingSchema } from "./helpers/tradingDb.js";

const BACKEND_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

function runCheck(): Promise<{ code: number | null; output: string }> {
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn("npx", ["tsx", "src/scripts/dbCheck.ts"], { cwd: BACKEND_ROOT });
    let output = "";
    child.stdout.on("data", (chunk: Buffer) => {
      output += chunk.toString();
    });
    child.stderr.on("data", (chunk: Buffer) => {
      output += chunk.toString();
    });
    child.on("error", rejectPromise);
    child.on("close", (code) => resolvePromise({ code, output }));
  });
}

describe("trading schema structure", () => {
  beforeAll(ensureTradingSchema);
  afterAll(closeDb);

  it("creates every table in the trading schema, not in public", async () => {
    const tables = await db().query<{ tablename: string }>(
      "SELECT tablename FROM pg_tables WHERE schemaname = 'trading' ORDER BY tablename",
    );
    const names = tables.rows.map((row) => row.tablename);
    expect(names).toContain("instruments");
    expect(names).toContain("wallets");
    expect(names).toContain("wallet_transactions");
    expect(names).toContain("charge_schedules");
    expect(names).toContain("charge_rules");
    expect(names).toContain("orders");
    expect(names).toContain("trades");
    expect(names).toContain("holdings");
    expect(names).toContain("positions");
    expect(names).toContain("holding_transactions");
    expect(names).toContain("outbox_events");
    expect(names).toContain("watchlists");
    expect(names).toContain("watchlist_items");
    expect(names).toContain("platform_settings");
    expect(names).toContain("admin_audit_log");
    expect(names).toContain("scheduler_job_status");
    expect(names).not.toContain("notifications");
    expect(names).not.toContain("quizzes");
    expect(names).not.toContain("learning_lessons");

    const leaked = await db().query<{ tablename: string }>(
      `SELECT tablename FROM pg_tables
        WHERE schemaname = 'public'
          AND tablename IN ('wallets', 'orders', 'watchlists', 'outbox_events', 'positions')`,
    );
    expect(leaked.rows).toHaveLength(0);
  });

  it("keeps its own migration history table", async () => {
    const result = await db().query<{ count: string }>(
      "SELECT count(*)::text AS count FROM trading.trading_migrations",
    );
    // 13 M1 migrations + 1764600000014_user-directory (phase M2).
    expect(Number(result.rows[0]?.count)).toBe(14);
  });

  it("creates the expected enums", async () => {
    const enums = await db().query<{ typname: string }>(
      `SELECT t.typname FROM pg_type t
         JOIN pg_namespace n ON n.oid = t.typnamespace
        WHERE n.nspname = 'trading' AND t.typtype = 'e'
        ORDER BY 1`,
    );
    const names = enums.rows.map((row) => row.typname);
    for (const expected of [
      "instrument_type",
      "exchange_code",
      "wallet_entry_type",
      "charge_schedule_status",
      "charge_side",
      "charge_calc_type",
      "charge_rounding",
      "order_side",
      "order_type",
      "order_status",
      "reservation_state",
      "position_status",
      "holding_entry_type",
    ]) {
      expect(names).toContain(expected);
    }
  });

  it("installs the extensions the schema depends on", async () => {
    const extensions = await db().query<{ extname: string }>("SELECT extname FROM pg_extension");
    const names = extensions.rows.map((row) => row.extname);
    expect(names).toContain("pgcrypto");
    expect(names).toContain("citext");
    expect(names).toContain("pg_trgm");
  });

  it("attaches every append-only guard and lifecycle trigger", async () => {
    const triggers = await db().query<{ tgname: string; enabled: string }>(
      `SELECT t.tgname, t.tgenabled::text AS enabled
         FROM pg_trigger t
         JOIN pg_class c ON c.oid = t.tgrelid
         JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'trading' AND NOT t.tgisinternal`,
    );
    const names = triggers.rows.map((row) => row.tgname);
    for (const expected of [
      "wallet_transactions_no_update_delete",
      "wallet_transactions_no_truncate",
      "holding_transactions_no_update_delete",
      "trades_no_update_delete",
      "admin_audit_log_no_update_delete",
      "orders_enforce_state_machine",
      "charge_rules_only_in_draft",
      "charge_schedules_enforce_lifecycle",
      "positions_freeze_when_closed",
    ]) {
      expect(names).toContain(expected);
    }
    expect(triggers.rows.every((row) => row.enabled !== "D")).toBe(true);
  });

  it("creates the partial indexes that encode the business rules", async () => {
    const indexes = await db().query<{ indexname: string }>(
      "SELECT indexname FROM pg_indexes WHERE schemaname = 'trading'",
    );
    const names = indexes.rows.map((row) => row.indexname);
    expect(names).toContain("charge_schedules_one_active_idx");
    expect(names).toContain("positions_one_open_idx");
    expect(names).toContain("watchlists_one_default_idx");
    expect(names).toContain("wallet_transactions_idempotency_key_idx");
    expect(names).toContain("outbox_events_due_idx");
  });

  it("points every user reference at public.\"User\"", async () => {
    const rows = await db().query<{ table_name: string; column_name: string; target: string }>(
      `SELECT cl.relname AS table_name, a.attname AS column_name,
              format('%I.%I', tn.nspname, tc.relname) AS target
         FROM pg_constraint c
         JOIN pg_class cl ON cl.oid = c.conrelid
         JOIN pg_namespace n ON n.oid = cl.relnamespace
         JOIN pg_class tc ON tc.oid = c.confrelid
         JOIN pg_namespace tn ON tn.oid = tc.relnamespace
         CROSS JOIN LATERAL unnest(c.conkey) AS k(attnum)
         JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum
        WHERE c.contype = 'f' AND n.nspname = 'trading'
          AND a.attname IN ('user_id', 'created_by', 'activated_by', 'actor_id', 'updated_by')`,
    );
    expect(rows.rows.length).toBeGreaterThanOrEqual(13);
    for (const row of rows.rows) {
      expect(row.target, `${row.table_name}.${row.column_name}`).toBe('public."User"');
    }
  });

  it("passes the db:check gate", async () => {
    const res = await runCheck();
    expect(res.code).toBe(0);
  }, 60_000);

  it("fails db:check when a shadow table or view exists in both public and trading", async () => {
    await db().query("CREATE TABLE public.instruments (id integer)");
    try {
      const res = await runCheck();
      expect(res.code).toBe(1);
      expect(res.output).toContain("[shadow-table]");
      expect(res.output).toContain("instruments");
    } finally {
      await db().query("DROP TABLE IF EXISTS public.instruments");
    }

    await db().query("CREATE VIEW public.user_directory AS SELECT 1 AS ok");
    try {
      const res = await runCheck();
      expect(res.code).toBe(1);
      expect(res.output).toContain("[shadow-table]");
      expect(res.output).toContain("user_directory");
    } finally {
      await db().query("DROP VIEW IF EXISTS public.user_directory");
    }
  }, 60_000);
});
