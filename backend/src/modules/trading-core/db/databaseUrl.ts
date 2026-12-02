import dotenv from "dotenv";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const BACKEND_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");

/**
 * Loads the repository-root `.env` exactly like `prisma7.config.ts` does.
 *
 * `dotenv` never overwrites variables that are already exported, so
 * `set -a; . .env.test` (the documented test recipe) and CI secrets always win.
 */
export function loadBackendEnv(): void {
  dotenv.config({ path: resolve(BACKEND_ROOT, "../.env"), quiet: true });
}

/**
 * Prisma-specific query parameters. `pg` ignores unknown parameters, but
 * `?schema=public` is meaningless to node-pg-migrate's own introspection and is
 * dropped so both tools read the same target.
 */
const PRISMA_ONLY_PARAMS = ["schema", "connection_limit", "pool_timeout", "socket_timeout"];

/** Returns a URL that node-postgres and node-pg-migrate both understand. */
export function sanitizeDatabaseUrl(raw: string): string {
  const url = new URL(raw);
  for (const param of PRISMA_ONLY_PARAMS) {
    url.searchParams.delete(param);
  }
  if (url.pathname === "" || url.pathname === "/") {
    throw new Error("DATABASE_URL does not name a database");
  }
  return url.toString();
}

/** The project's single database URL variable (preferring DIRECT_URL for migrations); never logged or echoed. */
export function requireDatabaseUrl(): string {
  const raw = process.env.DIRECT_URL?.trim() || process.env.DATABASE_URL;
  if (raw === undefined || raw.trim() === "") {
    throw new Error("DATABASE_URL is not set (see .env.example)");
  }
  return sanitizeDatabaseUrl(raw);
}

/** Safe-to-print identifier for logs: host, port and database name only. */
export function describeDatabase(raw: string): string {
  const url = new URL(raw);
  return `${url.hostname}:${url.port === "" ? "5432" : url.port}${url.pathname}`;
}
