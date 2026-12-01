/**
 * The `trading` schema is owned by node-pg-migrate (see
 * `backend/db/trading-core/migrations`) and is deliberately invisible to Prisma,
 * which owns `public` only. See `docs/trading-core/DATABASE.md`.
 *
 * Every connection that touches trading tables must run with this search_path:
 * trigger functions and the module SQL refer to their own tables by unqualified
 * name, while extensions (`pgcrypto`, `citext`, `pg_trgm`) and `"User"` live in
 * `public`.
 */
export const TRADING_SEARCH_PATH = "trading,public";

/**
 * pg `Pool` / `Client` options that pin the session search_path.
 *
 * ```ts
 * const pool = new Pool({ connectionString, ...tradingPoolOptions() });
 * ```
 */
export function tradingPoolOptions(): { options: string } {
  return { options: `-c search_path=${TRADING_SEARCH_PATH}` };
}
