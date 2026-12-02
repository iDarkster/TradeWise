/**
 * Runs node-pg-migrate against the `trading` schema only.
 *
 *   tsx src/scripts/tradingMigrate.ts up
 *   tsx src/scripts/tradingMigrate.ts down        # one migration
 *   tsx src/scripts/tradingMigrate.ts down 3      # three migrations
 *   tsx src/scripts/tradingMigrate.ts down all    # back to an empty schema
 *   tsx src/scripts/tradingMigrate.ts status
 *
 * The database URL comes from the project's existing `DATABASE_URL` variable.
 * It is sanitised (Prisma-only query parameters removed) and handed to
 * node-pg-migrate through a private variable so the value is never printed.
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "pg";
import {
  describeDatabase,
  loadBackendEnv,
  requireDatabaseUrl,
} from "../modules/trading-core/db/databaseUrl.js";
import { TRADING_SEARCH_PATH } from "../modules/trading-core/db/searchPath.js";

const BACKEND_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const MIGRATIONS_DIR = resolve(BACKEND_ROOT, "db/trading-core/migrations");
const SCHEMA = "trading";
// `public` is in the session search_path so that extension objects created by
// Prisma/other modules (pgcrypto, citext, pg_trgm and their operator classes)
// stay resolvable while the trading DDL runs. `trading` is first, so unqualified
// CREATE statements still land in the trading schema.
const MIGRATIONS_SCHEMA = "trading";
const MIGRATIONS_TABLE = "trading_migrations";
const URL_VARIABLE = "TRADING_MIGRATION_DATABASE_URL";

const PACKAGE_JSON = createRequire(import.meta.url).resolve("node-pg-migrate/package.json");
const CLI_PATH = resolve(dirname(PACKAGE_JSON), "bin/node-pg-migrate.js");

function baseArgs(): string[] {
  return [
    "-m",
    MIGRATIONS_DIR,
    "-s",
    SCHEMA,
    "public",
    "--create-schema",
    "--migrations-schema",
    MIGRATIONS_SCHEMA,
    "-t",
    MIGRATIONS_TABLE,
    "-d",
    URL_VARIABLE,
  ];
}

function runCli(args: string[], url: string): Promise<number> {
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(process.execPath, [CLI_PATH, ...args, ...baseArgs()], {
      cwd: BACKEND_ROOT,
      stdio: "inherit",
      env: { ...process.env, [URL_VARIABLE]: url },
    });
    child.on("error", rejectPromise);
    child.on("close", (code) => resolvePromise(code ?? 1));
  });
}

async function appliedCount(url: string): Promise<number> {
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    const result = await client.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM ${SCHEMA}.${MIGRATIONS_TABLE}`,
    );
    return Number(result.rows[0]?.count ?? "0");
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code === "42P01" || code === "3F000") return 0; // table/schema not created yet
    throw error;
  } finally {
    await client.end();
  }
}

async function printStatus(url: string): Promise<number> {
  const { readdir } = await import("node:fs/promises");
  const files = (await readdir(MIGRATIONS_DIR)).filter((name) => name.endsWith(".sql")).sort();

  const client = new Client({ connectionString: url });
  await client.connect();
  let applied: string[] = [];
  try {
    const result = await client.query<{ name: string }>(
      `SELECT name FROM ${SCHEMA}.${MIGRATIONS_TABLE} ORDER BY run_on, id`,
    );
    applied = result.rows.map((row) => row.name);
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code !== "42P01" && code !== "3F000") throw error;
  } finally {
    await client.end();
  }

  console.log(`Database: ${describeDatabase(url)}`);
  console.log(`Schema:   ${SCHEMA} (search_path: ${TRADING_SEARCH_PATH})`);
  console.log(`Applied:  ${applied.length} / ${files.length}`);
  for (const file of files) {
    const name = file.replace(/\.sql$/, "");
    console.log(`  ${applied.includes(name) ? "[x]" : "[ ]"} ${name}`);
  }
  return applied.length === files.length ? 0 : 0;
}

async function main(): Promise<void> {
  loadBackendEnv();
  const url = requireDatabaseUrl();
  const [action = "up", argument] = process.argv.slice(2);

  if (action === "status") {
    await printStatus(url);
    return;
  }

  let args: string[];
  if (action === "up") {
    args = ["up"];
  } else if (action === "down") {
    if (argument === "all") {
      const count = await appliedCount(url);
      if (count === 0) {
        console.log("Nothing to roll back.");
        return;
      }
      args = ["down", String(count)];
    } else {
      args = ["down", argument ?? "1"];
    }
  } else {
    console.error(`Unknown action "${action}". Use up, down or status.`);
    process.exitCode = 1;
    return;
  }

  const code = await runCli(args, url);
  if (code !== 0) {
    process.exitCode = code;
  }
}

await main();
