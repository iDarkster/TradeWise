import pg from 'pg';
import { env } from '../config/tradingConfig.js';
import { logger } from '../config/logger.js';
import { getDatabaseUrl } from '../context.js';
import { TRADING_SEARCH_PATH } from './searchPath.js';

const { Pool } = pg;

/**
 * The module's own PostgreSQL pool.
 *
 * It is deliberately separate from Prisma's pool: the module speaks raw SQL and
 * every connection must run with `search_path = trading,public` so the trading
 * tables resolve unqualified while extensions and public."User" stay reachable.
 *
 * Keep NUMERIC values as strings. Money is never represented as a JS float;
 * use src/utils/money.js (decimal.js) for arithmetic.
 */
pg.types.setTypeParser(1700, (value) => value);
// DATE columns stay as YYYY-MM-DD strings (no local-timezone drifting).
pg.types.setTypeParser(1082, (value) => value);

/**
 * Connection budgeting: this pool's max (TRADING_DB_POOL_MAX, default 10) is
 * added to Prisma's pool and to the migration client. PostgreSQL's
 * max_connections must cover both plus operational headroom; see
 * docs/trading-core/SERVER.md.
 */
function createPool() {
  const rawUrl = getDatabaseUrl();
  // PgBouncer transaction poolers (e.g. Neon `-pooler`) reject startup
  // `options: -c search_path=...`; use DIRECT_URL when available for the raw pool.
  const connectionString =
    rawUrl.includes('-pooler.') && process.env.DIRECT_URL?.trim()
      ? process.env.DIRECT_URL.trim()
      : rawUrl;

  const instance = new Pool({
    connectionString,
    max: env.TRADING_DB_POOL_MAX,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    application_name: 'tradewise-trading-core',
    options: `-c search_path=${TRADING_SEARCH_PATH}`,
  });

  instance.on('error', (error) => {
    logger.error({ err: error }, 'Unexpected idle PostgreSQL client error');
  });

  return instance;
}

let instance = null;

/** Creates the pool object without opening a connection. */
export function primePool() {
  if (!instance) instance = createPool();
  return instance;
}

/**
 * Lazy proxy: the pool is created on first use, after the facade has registered
 * the connection string through the module context. Every Pool member
 * (`query`, `connect`, `end`, `on`, `totalCount`, …) is forwarded.
 *
 * @type {import('pg').Pool}
 */
export const pool = new Proxy(
  {},
  {
    get(_target, property) {
      const real = primePool();
      const value = real[property];
      return typeof value === 'function' ? value.bind(real) : value;
    },
    has(_target, property) {
      return property in primePool();
    },
  },
);

/**
 * Run `fn` inside a single transaction on one checked-out client.
 * Commits on success, rolls back on failure, and always releases the client.
 *
 * @template T
 * @param {(client: pg.PoolClient) => Promise<T>} fn
 * @returns {Promise<T>}
 */
export async function withTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackError) {
      logger.error({ err: rollbackError }, 'Transaction rollback failed');
    }
    throw error;
  } finally {
    client.release();
  }
}

export async function closePool() {
  if (!instance) return;
  const open = instance;
  instance = null;
  await open.end();
}
