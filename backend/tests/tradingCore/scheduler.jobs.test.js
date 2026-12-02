import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { pool } from '../../src/modules/trading-core/db/pool.js';
import {
  resetScheduledJobGuards,
  runScheduledJob,
  summariseDetails,
} from '../../src/modules/trading-core/jobs/runScheduledJob.js';
import { setMarketStatusOverride } from '../../src/modules/trading-core/services/marketData/marketClock.service.js';
import { runExpiryPass, runMatchingPass } from '../../src/modules/trading-core/services/trading/matching.service.js';
import {
  OUTBOX_RETENTION_LOCK_KEY,
  runOutboxRetentionPass,
} from '../../src/modules/trading-core/services/trading/outboxRetention.service.js';
import { buildApp } from './helpers/app.js';
import { registerUser } from './helpers/auth.js';
import { resetDatabase } from './helpers/db.js';
import {
  newClientOrderId,
  ordersFor,
  place,
  seedInstrument,
  seedStalePendingBuyOrder,
  setQuote,
  walletFor,
} from './helpers/trading.js';

const app = buildApp();
const silent = { info() {}, warn() {}, error() {} };

async function jobRow(name) {
  const { rows } = await pool.query('SELECT * FROM scheduler_job_status WHERE job_name = $1', [
    name,
  ]);
  return rows[0] ?? null;
}

beforeEach(async () => {
  await resetDatabase();
  resetScheduledJobGuards();
  setMarketStatusOverride(null);
});

afterEach(() => {
  setMarketStatusOverride(null);
});

afterAll(async () => {
  // Shared pool closed by teardown.
});

describe('runScheduledJob registry & lifecycle', () => {
  it('records a successful run with numeric counts only', async () => {
    await runScheduledJob({
      name: 'trading-matching',
      log: silent,
      fn: async () => ({ ordersSeen: 2, executed: 1, token: 'do-not-store' }),
    });

    const status = await jobRow('trading-matching');
    expect(status.last_status).toBe('success');
    expect(Number(status.run_count)).toBe(1);
    expect(Number(status.failure_count)).toBe(0);
    expect(status.last_duration_ms).toBeGreaterThanOrEqual(0);
    expect(status.last_details).toEqual({ ordersSeen: 2, executed: 1 });
    expect(status.last_success_at).not.toBeNull();
  });

  it('records failures, increments counters, and resets consecutive failures on recovery', async () => {
    await runScheduledJob({
      name: 'trading-expiry',
      log: silent,
      fn: async () => {
        throw new Error('boom');
      },
    });

    let status = await jobRow('trading-expiry');
    expect(status.last_status).toBe('failed');
    expect(status.last_error).toBe('boom');
    expect(Number(status.failure_count)).toBe(1);
    expect(status.consecutive_failures).toBe(1);

    await runScheduledJob({
      name: 'trading-expiry',
      log: silent,
      fn: async () => ({ expired: 1 }),
    });

    status = await jobRow('trading-expiry');
    expect(status.last_status).toBe('success');
    expect(status.consecutive_failures).toBe(0);
    expect(Number(status.failure_count)).toBe(1);
    expect(Number(status.run_count)).toBe(2);
  });

  it('does not record a run when an advisory lock reports skipped', async () => {
    await runScheduledJob({
      name: 'outbox-retention',
      log: silent,
      fn: async () => ({ processedDeleted: 1, unprocessedDeleted: 0, totalDeleted: 1 }),
    });
    const before = await jobRow('outbox-retention');

    const result = await runScheduledJob({
      name: 'outbox-retention',
      log: silent,
      fn: async () => ({ skipped: true, reason: 'locked' }),
    });
    expect(result).toEqual({ skipped: true, reason: 'locked' });
    const after = await jobRow('outbox-retention');
    expect({ ...after, updated_at: null }).toEqual({ ...before, updated_at: null });
  });

  it('rejects unknown job names without writing scheduler_job_status', async () => {
    const res = await runScheduledJob({ name: 'unknown-job', log: silent, fn: async () => ({}) });
    expect(res.skipped).toBe(true);
    const { rows } = await pool.query('SELECT count(*)::int AS n FROM scheduler_job_status');
    expect(rows[0].n).toBe(0);
  });

  it('summariseDetails keeps finite numbers only', () => {
    expect(
      summariseDetails({ a: 1, b: 'x', c: true, d: {}, e: Number.NaN, f: 2.5 }),
    ).toEqual({ a: 1, f: 2.5 });
  });
});

describe('trading-matching & trading-expiry jobs', () => {
  it('matches eligible limit orders and skips locked orders without failing siblings', async () => {
    setMarketStatusOverride('open');
    const { user, accessToken } = await registerUser(app);
    const instrument = await seedInstrument({ symbol: 'MATCHJ', price: '1000.0000' });

    const first = await place(app, accessToken, {
      instrumentId: instrument.id,
      side: 'BUY',
      orderType: 'LIMIT',
      quantity: 2,
      limitPrice: '950.0000',
      clientOrderId: newClientOrderId(),
    });
    const second = await place(app, accessToken, {
      instrumentId: instrument.id,
      side: 'BUY',
      orderType: 'LIMIT',
      quantity: 2,
      limitPrice: '950.0000',
      clientOrderId: newClientOrderId(),
    });
    const firstId = first.body.data.order.id;
    const secondId = second.body.data.order.id;

    await setQuote(instrument.id, { price: '940.0000' });

    // Lock the first order row in another connection to prove FOR UPDATE SKIP LOCKED skips it.
    const lockClient = await pool.connect();
    try {
      await lockClient.query('BEGIN');
      await lockClient.query('SELECT id FROM orders WHERE id = $1 FOR UPDATE', [firstId]);

      const pass = await runMatchingPass();
      expect(pass.skipped).toBe(false);
      expect(pass.executed).toBe(1);

      await lockClient.query('COMMIT');
    } finally {
      lockClient.release();
    }

    const rows = await ordersFor(user.id);
    const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
    expect(byId[firstId].status).toBe('PENDING');
    expect(byId[secondId].status).toBe('EXECUTED');
  });

  it('expires stale pending orders and releases reserved funds', async () => {
    setMarketStatusOverride('open');
    const { user } = await registerUser(app);
    const instrument = await seedInstrument({ symbol: 'EXPJ', price: '1000.0000' });

    await seedStalePendingBuyOrder({
      userId: user.id,
      instrumentId: instrument.id,
      amount: '4500.0000',
    });

    const beforeWallet = await walletFor(user.id);
    expect(beforeWallet.reserved_balance).toBe('4500.0000');
    expect(beforeWallet.available_balance).toBe('995500.0000');

    const pass = await runExpiryPass();
    expect(pass).toMatchObject({ skipped: false, expired: 1, failed: 0 });

    const [expired] = await ordersFor(user.id);
    expect(expired.status).toBe('CANCELLED');
    expect(expired.status_reason).toBe('EXPIRED');
    expect(expired.reservation_state).toBe('RELEASED');

    const wallet = await walletFor(user.id);
    expect(wallet.reserved_balance).toBe('0.0000');
    expect(wallet.available_balance).toBe('1000000.0000');
  });
});

describe('outbox-retention job', () => {
  async function insertEvent({ processedDaysAgo = null, createdDaysAgo = 0 }) {
    const { rows } = await pool.query(
      `INSERT INTO outbox_events (user_id, event_type, payload, created_at, processed_at)
       VALUES (
         NULL,
         'ORDER_PLACED',
         '{}'::jsonb,
         now() - make_interval(days => $1),
         CASE WHEN $2::int IS NULL THEN NULL ELSE now() - make_interval(days => $2) END
       )
       RETURNING id`,
      [createdDaysAgo, processedDaysAgo],
    );
    return rows[0].id;
  }

  it('deletes old processed and unprocessed rows past their respective thresholds and keeps fresh rows', async () => {
    const oldProcessed = await insertEvent({ createdDaysAgo: 40, processedDaysAgo: 31 });
    const freshProcessed = await insertEvent({ createdDaysAgo: 40, processedDaysAgo: 29 });
    const oldUnprocessed = await insertEvent({ createdDaysAgo: 91, processedDaysAgo: null });
    const freshUnprocessed = await insertEvent({ createdDaysAgo: 89, processedDaysAgo: null });
    const brandNew = await insertEvent({ createdDaysAgo: 0, processedDaysAgo: null });

    const warnings = [];
    const mockLog = {
      info() {},
      warn(obj, msg) {
        warnings.push({ obj, msg });
      },
      error() {},
    };

    const result = await runScheduledJob({
      name: 'outbox-retention',
      log: mockLog,
      fn: () => runOutboxRetentionPass({ processedDays: 30, unprocessedDays: 90, log: mockLog }),
    });

    expect(result).toMatchObject({
      skipped: false,
      processedDeleted: 1,
      unprocessedDeleted: 1,
      totalDeleted: 2,
    });

    expect(warnings).toHaveLength(1);
    expect(warnings[0].obj).toMatchObject({ unprocessedDeleted: 1, unprocessedDays: 90 });

    const { rows: remaining } = await pool.query('SELECT id FROM outbox_events');
    const remainingIds = remaining.map((r) => r.id);
    expect(remainingIds).not.toContain(oldProcessed);
    expect(remainingIds).not.toContain(oldUnprocessed);
    expect(remainingIds).toContain(freshProcessed);
    expect(remainingIds).toContain(freshUnprocessed);
    expect(remainingIds).toContain(brandNew);

    const status = await jobRow('outbox-retention');
    expect(status.last_status).toBe('success');
    expect(status.last_details).toEqual({
      processedDeleted: 1,
      unprocessedDeleted: 1,
      totalDeleted: 2,
    });
  });

  it('skips cleanly without deleting when advisory lock is held by another session', async () => {
    const oldProcessed = await insertEvent({ createdDaysAgo: 40, processedDaysAgo: 35 });

    const lockClient = await pool.connect();
    try {
      const { rows } = await lockClient.query('SELECT pg_try_advisory_lock($1) AS locked', [
        OUTBOX_RETENTION_LOCK_KEY,
      ]);
      expect(rows[0].locked).toBe(true);

      const res = await runOutboxRetentionPass({ log: silent });
      expect(res).toEqual({ skipped: true, reason: 'locked' });

      const { rows: remaining } = await pool.query('SELECT id FROM outbox_events WHERE id = $1', [
        oldProcessed,
      ]);
      expect(remaining).toHaveLength(1);

      await lockClient.query('SELECT pg_advisory_unlock($1)', [OUTBOX_RETENTION_LOCK_KEY]);
    } finally {
      lockClient.release();
    }
  });
});
