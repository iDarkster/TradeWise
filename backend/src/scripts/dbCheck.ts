/**
 * Structural verification of the `trading` schema.
 *
 * Exits 1 when anything expected is missing, so it can gate deployments:
 *   npm run db:check
 */
import { Client } from "pg";
import { describeDatabase, loadBackendEnv, requireDatabaseUrl } from "../modules/trading-core/db/databaseUrl.js";
import { TRADING_SEARCH_PATH } from "../modules/trading-core/db/searchPath.js";

const EXPECTED_TABLES = [
  "instruments",
  "market_quotes",
  "price_history",
  "market_chart_cache",
  "market_sync_log",
  "platform_settings",
  "admin_audit_log",
  "wallets",
  "wallet_transactions",
  "charge_schedules",
  "charge_rules",
  "positions",
  "holdings",
  "holding_transactions",
  "orders",
  "trades",
  "outbox_events",
  "watchlists",
  "watchlist_items",
  "scheduler_job_status",
] as const;

/** Views the module reads through; `user_directory` is its only identity surface. */
const EXPECTED_VIEWS = ["user_directory"] as const;

const EXPECTED_ENUMS = [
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
] as const;

const EXPECTED_TRIGGERS = [
  "platform_settings_set_updated_at",
  "admin_audit_log_no_update_delete",
  "admin_audit_log_no_truncate",
  "wallet_transactions_no_update_delete",
  "wallet_transactions_no_truncate",
  "holding_transactions_no_update_delete",
  "holding_transactions_no_truncate",
  "trades_no_update_delete",
  "trades_no_truncate",
  "holdings_no_delete",
  "holdings_no_truncate",
  "orders_enforce_state_machine",
  "charge_rules_only_in_draft",
  "charge_schedules_enforce_lifecycle",
  "positions_freeze_when_closed",
  "watchlists_set_updated_at",
  "scheduler_job_status_set_updated_at",
] as const;

const EXPECTED_FUNCTIONS = [
  "set_updated_at",
  "forbid_update_delete",
  "forbid_truncate",
  "charge_rules_only_in_draft",
  "charge_schedules_enforce_lifecycle",
  "orders_enforce_state_machine",
  "holdings_forbid_delete",
  "positions_freeze_when_closed",
] as const;

const EXPECTED_EXTENSIONS = ["pgcrypto", "citext", "pg_trgm"] as const;

/** Columns that identify a public."User" and must never point anywhere else. */
const USER_REFERENCE_COLUMNS = ["user_id", "created_by", "activated_by", "actor_id", "updated_by"] as const;

/** Tables that must carry at least one of those columns. */
const USER_REFERENCING_TABLES = [
  "platform_settings",
  "admin_audit_log",
  "wallets",
  "wallet_transactions",
  "charge_schedules",
  "positions",
  "holdings",
  "holding_transactions",
  "orders",
  "trades",
  "outbox_events",
  "watchlists",
] as const;

interface Failure {
  check: string;
  detail: string;
}

async function main(): Promise<void> {
  loadBackendEnv();
  const url = requireDatabaseUrl();
  const client = new Client({ connectionString: url, options: `-c search_path=${TRADING_SEARCH_PATH}` });
  await client.connect();

  const failures: Failure[] = [];
  const notes: string[] = [];

  const missing = (found: string[], expected: readonly string[], label: string): void => {
    for (const name of expected) {
      if (!found.includes(name)) failures.push({ check: label, detail: `missing ${name}` });
    }
  };

  try {
    const schema = await client.query<{ nspname: string }>(
      "SELECT nspname FROM pg_namespace WHERE nspname = $1",
      ["trading"],
    );
    if (schema.rowCount === 0) {
      failures.push({ check: "schema", detail: "schema trading does not exist" });
    }

    const tables = await client.query<{ tablename: string }>(
      "SELECT tablename FROM pg_tables WHERE schemaname = 'trading'",
    );
    missing(tables.rows.map((r) => r.tablename), EXPECTED_TABLES, "table");

    const views = await client.query<{ viewname: string }>(
      "SELECT viewname FROM pg_views WHERE schemaname = 'trading'",
    );
    missing(
      views.rows.map((r) => r.viewname),
      EXPECTED_VIEWS,
      "view",
    );

    const enums = await client.query<{ typname: string }>(
      `SELECT t.typname FROM pg_type t
         JOIN pg_namespace n ON n.oid = t.typnamespace
        WHERE n.nspname = 'trading' AND t.typtype = 'e'`,
    );
    missing(enums.rows.map((r) => r.typname), EXPECTED_ENUMS, "enum");

    const triggers = await client.query<{ tgname: string }>(
      `SELECT t.tgname FROM pg_trigger t
         JOIN pg_class c ON c.oid = t.tgrelid
         JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'trading' AND NOT t.tgisinternal`,
    );
    missing(triggers.rows.map((r) => r.tgname), EXPECTED_TRIGGERS, "trigger");

    const functions = await client.query<{ proname: string }>(
      `SELECT p.proname FROM pg_proc p
         JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'trading'`,
    );
    missing(functions.rows.map((r) => r.proname), EXPECTED_FUNCTIONS, "function");

    const extensions = await client.query<{ extname: string }>(
      "SELECT extname FROM pg_extension",
    );
    missing(extensions.rows.map((r) => r.extname), EXPECTED_EXTENSIONS, "extension");

    const userFks = await client.query<{ table_name: string; column_name: string; target: string }>(
      `SELECT cl.relname AS table_name,
              a.attname AS column_name,
              format('%I.%I', tn.nspname, tc.relname) AS target
         FROM pg_constraint c
         JOIN pg_class cl ON cl.oid = c.conrelid
         JOIN pg_namespace n ON n.oid = cl.relnamespace
         JOIN pg_class tc ON tc.oid = c.confrelid
         JOIN pg_namespace tn ON tn.oid = tc.relnamespace
         CROSS JOIN LATERAL unnest(c.conkey) AS k(attnum)
         JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum
        WHERE c.contype = 'f' AND n.nspname = 'trading'`,
    );
    const userColumns: readonly string[] = USER_REFERENCE_COLUMNS;
    const userTargets = userFks.rows.filter((row) => userColumns.includes(row.column_name));
    const toUser = userTargets.filter((row) => row.target === 'public."User"');
    for (const row of userTargets) {
      if (row.target !== 'public."User"') {
        failures.push({
          check: "user-fk",
          detail: `${row.table_name}.${row.column_name} points at ${row.target}`,
        });
      }
    }
    for (const table of USER_REFERENCING_TABLES) {
      if (!toUser.some((row) => row.table_name === table)) {
        failures.push({ check: "user-fk", detail: `${table} has no FK to public."User"` });
      }
    }
    notes.push(`${toUser.length} foreign keys reference public."User"`);

    const badTriggers = await client.query<{ tgname: string }>(
      `SELECT t.tgname FROM pg_trigger t
         JOIN pg_class c ON c.oid = t.tgrelid
         JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'trading' AND t.tgenabled = 'D'`,
    );
    for (const row of badTriggers.rows) {
      failures.push({ check: "trigger", detail: `${row.tgname} is disabled` });
    }

    try {
      const migrations = await client.query<{ count: string }>(
        "SELECT count(*)::text AS count FROM trading.trading_migrations",
      );
      notes.push(`${migrations.rows[0]?.count ?? "0"} trading migrations recorded`);
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (code !== "42P01" && code !== "3F000") throw error;
      failures.push({ check: "migrations", detail: "trading.trading_migrations does not exist" });
    }

    // Shadow-table guard: fail if any table or view name exists in both `public` and `trading`.
    // A shadow table in `public` (e.g. from an unintended migration) risks silent schema leakage
    // or confusion alongside `trading.*` when search_path includes both schemas.
    const shadows = await client.query<{ name: string; public_kind: string; trading_kind: string }>(
      `SELECT p.name, p.kind AS public_kind, t.kind AS trading_kind
         FROM (
           SELECT tablename AS name, 'table' AS kind FROM pg_tables WHERE schemaname = 'public'
           UNION ALL
           SELECT viewname AS name, 'view' AS kind FROM pg_views WHERE schemaname = 'public'
         ) p
         JOIN (
           SELECT tablename AS name, 'table' AS kind FROM pg_tables WHERE schemaname = 'trading'
           UNION ALL
           SELECT viewname AS name, 'view' AS kind FROM pg_views WHERE schemaname = 'trading'
         ) t ON p.name = t.name
        ORDER BY p.name`,
    );
    for (const row of shadows.rows) {
      failures.push({
        check: "shadow-table",
        detail: `${row.public_kind} "${row.name}" exists in both public and trading (${row.trading_kind})`,
      });
    }
    notes.push("0 shadow tables/views in public matching trading");
  } finally {
    await client.end();
  }

  console.log(`trading schema check — ${describeDatabase(url)}`);
  for (const note of notes) console.log(`  · ${note}`);

  if (failures.length === 0) {
    console.log(`PASS: ${EXPECTED_TABLES.length} tables, ${EXPECTED_VIEWS.length} view, ` +
      `${EXPECTED_ENUMS.length} enums, ${EXPECTED_TRIGGERS.length} triggers, ` +
      `${EXPECTED_FUNCTIONS.length} functions, ${EXPECTED_EXTENSIONS.length} extensions`);
    return;
  }

  console.error(`FAIL: ${failures.length} problem(s)`);
  for (const failure of failures) console.error(`  ✗ [${failure.check}] ${failure.detail}`);
  process.exitCode = 1;
}

await main();
