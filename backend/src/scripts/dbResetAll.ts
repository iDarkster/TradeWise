/**
 * Guarded full reset: drops the `trading` schema, resets `public` through
 * Prisma, then re-applies both migration histories.
 *
 * `prisma migrate reset` drops and recreates the `public` schema with CASCADE,
 * which silently removes the foreign keys that the trading tables hold on
 * `public."User"` while leaving the trading rows behind (verified in the M1
 * spike, see `docs/trading-core/DATABASE.md`). Dropping `trading` first is what
 * makes a reset deterministic.
 *
 * Refuses to run in production and against a database whose name does not look
 * like a development database. `--allow-non-matching-name` is required for
 * databases such as `tradewise` (this repository's default).
 */
import { spawn } from "node:child_process";
import { Client } from "pg";
import { describeDatabase, loadBackendEnv, requireDatabaseUrl } from "../modules/trading-core/db/databaseUrl.js";

const SAFE_DATABASE_NAME = /dev|test|local|spike|e2e/i;

function run(command: string, args: string[]): Promise<void> {
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(command, args, { stdio: "inherit", env: process.env });
    child.on("error", rejectPromise);
    child.on("close", (code) => {
      if (code === 0) resolvePromise();
      else rejectPromise(new Error(`${command} ${args.join(" ")} exited with ${String(code)}`));
    });
  });
}

async function dropTradingSchema(url: string): Promise<void> {
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    await client.query("DROP SCHEMA IF EXISTS trading CASCADE");
  } finally {
    await client.end();
  }
}

async function main(): Promise<void> {
  loadBackendEnv();
  const url = requireDatabaseUrl();
  const databaseName = new URL(url).pathname.replace(/^\//, "");
  const overridden = process.argv.includes("--allow-non-matching-name");

  if (process.env.NODE_ENV === "production") {
    throw new Error("refusing to reset: NODE_ENV is production");
  }
  if (!SAFE_DATABASE_NAME.test(databaseName)) {
    if (!overridden) {
      throw new Error(
        `refusing to reset: database name "${databaseName}" does not match ${SAFE_DATABASE_NAME.source}. ` +
          "Re-run with --allow-non-matching-name if this really is a development database.",
      );
    }
    console.warn(`WARNING: resetting "${databaseName}" although its name looks like a production database.`);
  }

  console.log(`Resetting ${describeDatabase(url)}`);
  console.log("1/3 drop schema trading");
  await dropTradingSchema(url);

  console.log("2/3 prisma migrate reset (drops and rebuilds public; no seed is wired in prisma7.config.ts)");
  await run("npx", ["prisma", "migrate", "reset", "--force", "--config", "prisma7.config.ts"]);

  console.log("3/3 trading migrations + structural check");
  await run("npx", ["tsx", "src/scripts/tradingMigrate.ts", "up"]);
  await run("npx", ["tsx", "src/scripts/dbCheck.ts"]);

  console.log("Reset complete.");
}

await main();
