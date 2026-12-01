// Import first: it initialises the module context (database URL) via the host
// composition root, so the module's pool proxy below can resolve a connection.
import './app.js';
import { pool } from '../../../src/modules/trading-core/db/pool.js';
import { resetRateLimits } from '../../../src/modules/trading-core/middleware/rateLimit.js';
import {
  invalidateScheduleCache,
  seedDefaultSchedule,
} from '../../../src/modules/trading-core/services/chargeSchedule.service.js';
import { invalidateTradingConfigCache } from '../../../src/modules/trading-core/services/trading/tradingConfig.service.js';
import { pruneTrackedUsers } from './auth.js';

/**
 * Trading tables only. The host's `public` schema is NEVER truncated, dropped
 * or cascaded into: it holds teammate-owned tables.
 */
const TRADING_TABLES = [
  'charge_rules',
  'charge_schedules',
  'outbox_events',
  'trades',
  'holding_transactions',
  'orders',
  'holdings',
  'positions',
  'watchlist_items',
  'watchlists',
  'market_sync_log',
  'market_chart_cache',
  'price_history',
  'market_quotes',
  'instruments',
  'wallet_transactions',
  'wallets',
  'admin_audit_log',
  'scheduler_job_status',
];

/**
 * Tables whose append-only TRUNCATE trigger must be disabled for the cleanup
 * window. Production triggers are never altered permanently: USER triggers are
 * disabled inside this window and re-enabled in the `finally` below.
 */
const APPEND_ONLY_TABLES = [
  'wallet_transactions',
  'admin_audit_log',
  'trades',
  'holding_transactions',
  'holdings',
];

/**
 * Empties the charge configuration tables.
 *
 * trades references charge_schedules, so the truncate needs CASCADE — and
 * trades is append-only, which means its USER triggers are disabled for this
 * cleanup window only.
 */
export async function truncateChargeTables() {
  const client = await pool.connect();
  try {
    await client.query('ALTER TABLE trades DISABLE TRIGGER USER');
    try {
      await client.query('TRUNCATE charge_rules, charge_schedules RESTART IDENTITY CASCADE');
    } finally {
      await client.query('ALTER TABLE trades ENABLE TRIGGER USER');
    }
  } finally {
    client.release();
  }

  invalidateScheduleCache();
}

/**
 * Empties the trading tables between tests and restores the configuration rows
 * a suite expects (initial balance, trading config, default charge schedule).
 *
 * The host's user rows are untouched; only users created through
 * `helpers/auth.js` are removed, and only after their trading rows are gone.
 */
export async function resetDatabase() {
  const client = await pool.connect();
  try {
    for (const table of APPEND_ONLY_TABLES) {
      await client.query(`ALTER TABLE ${table} DISABLE TRIGGER USER`);
    }
    try {
      await client.query(`TRUNCATE TABLE ${TRADING_TABLES.join(', ')} RESTART IDENTITY CASCADE`);
    } finally {
      for (const table of APPEND_ONLY_TABLES) {
        await client.query(`ALTER TABLE ${table} ENABLE TRIGGER USER`);
      }
    }

    // The platform settings are real configuration, so reset them rather than
    // drop them — a test that changes the starting balance or the trading mode
    // must not leak into the next.
    await client.query(
      `INSERT INTO platform_settings (key, value, updated_by)
       VALUES ('initial_virtual_balance', '{"amount": "1000000.0000", "currency": "INR"}'::jsonb, NULL)
       ON CONFLICT (key) DO UPDATE
         SET value = EXCLUDED.value, updated_by = NULL, updated_at = now()`,
    );
    await client.query(
      `INSERT INTO platform_settings (key, value, updated_by)
       VALUES ('trading_config', '{"mode": "PRACTICE", "priceBandPercent": "20", "maxOrderValue": "10000000.0000", "pendingOrderExpiryDays": 7, "maxPendingOrdersPerUser": 50}'::jsonb, NULL)
       ON CONFLICT (key) DO UPDATE
         SET value = EXCLUDED.value, updated_by = NULL, updated_at = now()`,
    );

    // Charge rates are configuration too: every suite starts with the default
    // active schedule (v1), and a test that wants "no active schedule" can
    // remove it explicitly.
    invalidateScheduleCache();
    invalidateTradingConfigCache();
    await seedDefaultSchedule(client);
  } finally {
    client.release();
  }

  // Accounts created by earlier tests in this process, now that their trading
  // rows are gone (the host's wallets FK is ON DELETE RESTRICT).
  await pruneTrackedUsers();

  resetRateLimits();
  invalidateScheduleCache();
  invalidateTradingConfigCache();
}

export { pool };
