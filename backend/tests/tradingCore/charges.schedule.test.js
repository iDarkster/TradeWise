import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { withTransaction } from '../../src/modules/trading-core/db/pool.js';
import { DEFAULT_CHARGE_SCHEDULE } from '../../src/modules/trading-core/config/charges.js';
import {
  activateSchedule,
  computeCharges,
  createDraft,
  invalidateScheduleCache,
  seedDefaultSchedule,
} from '../../src/modules/trading-core/services/chargeSchedule.service.js';
import { pool, resetDatabase, truncateChargeTables } from './helpers/db.js';

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  // pool is shared for the whole run; never closed by a single file
});

async function activeSchedule() {
  const { rows } = await pool.query(
    "SELECT * FROM charge_schedules WHERE status = 'active' ORDER BY version DESC LIMIT 1",
  );
  return rows[0];
}

async function ruleRows(scheduleId) {
  const { rows } = await pool.query(
    'SELECT * FROM charge_rules WHERE schedule_id = $1 ORDER BY display_order',
    [scheduleId],
  );
  return rows;
}

function cloneRules(overrides = {}) {
  return DEFAULT_CHARGE_SCHEDULE.rules.map((rule) => ({
    ...rule,
    ...(overrides[rule.componentCode] ?? {}),
  }));
}

describe('default charge schedule seed', () => {
  it('is idempotent and creates exactly one active version', async () => {
    const before = await activeSchedule();
    expect(before.version).toBe(1);
    expect(await ruleRows(before.id)).toHaveLength(7);

    const again = await seedDefaultSchedule();
    expect(again.created).toBe(false);
    expect(again.scheduleId).toBe(before.id);

    const { rows } = await pool.query('SELECT count(*)::int AS count FROM charge_schedules');
    expect(rows[0].count).toBe(1);
  });

  it('bootstraps from empty and then leaves the schedule alone', async () => {
    await truncateChargeTables();
    invalidateScheduleCache();

    const first = await seedDefaultSchedule();
    expect(first).toMatchObject({ created: true, version: 1, status: 'active', rules: 7 });

    const second = await seedDefaultSchedule();
    expect(second).toMatchObject({ created: false, scheduleId: first.scheduleId });
  });
});

describe('charge schedule database guarantees', () => {
  it('allows at most one active schedule per segment', async () => {
    await expect(
      pool.query(
        `INSERT INTO charge_schedules (segment, version, name, status, effective_from)
         VALUES ('EQUITY_DELIVERY', 99, 'Second active', 'active', now())`,
      ),
    ).rejects.toMatchObject({ code: '23505' });

    const { rows } = await pool.query(
      "SELECT count(*)::int AS count FROM charge_schedules WHERE status = 'active'",
    );
    expect(rows[0].count).toBe(1);
  });

  it('enforces the status/effective-date CHECKs', async () => {
    await expect(
      pool.query(
        `INSERT INTO charge_schedules (segment, version, name, status, effective_from)
         VALUES ('EQUITY_DELIVERY', 50, 'Draft with date', 'draft', now())`,
      ),
    ).rejects.toMatchObject({ code: '23514' });

    await expect(
      pool.query(
        `INSERT INTO charge_schedules (segment, version, name, status)
         VALUES ('EQUITY_DELIVERY', 51, 'Active without date', 'active')`,
      ),
    ).rejects.toMatchObject({ code: '23514' });

    await expect(
      pool.query(
        `INSERT INTO charge_schedules (segment, version, name, status, effective_from)
         VALUES ('EQUITY_DELIVERY', 52, 'Retired without end', 'retired', now())`,
      ),
    ).rejects.toMatchObject({ code: '23514' });

    await expect(
      pool.query(
        `INSERT INTO charge_schedules (segment, version, name)
         VALUES ('INTRADAY', 53, 'Bad segment')`,
      ),
    ).rejects.toMatchObject({ code: '23514' });
  });

  it('freezes an active schedule and its rules', async () => {
    const active = await activeSchedule();

    await expect(
      pool.query('UPDATE charge_schedules SET name = $2 WHERE id = $1', [active.id, 'Renamed']),
    ).rejects.toMatchObject({ code: '23001' });

    await expect(
      pool.query("UPDATE charge_schedules SET status = 'draft' WHERE id = $1", [active.id]),
    ).rejects.toMatchObject({ code: '23001' });

    await expect(
      pool.query('DELETE FROM charge_schedules WHERE id = $1', [active.id]),
    ).rejects.toMatchObject({ code: '23001' });

    await expect(
      pool.query("UPDATE charge_rules SET label = 'Edited' WHERE schedule_id = $1", [active.id]),
    ).rejects.toMatchObject({ code: '23001' });

    await expect(
      pool.query('DELETE FROM charge_rules WHERE schedule_id = $1', [active.id]),
    ).rejects.toMatchObject({ code: '23001' });

    await expect(
      pool.query(
        `INSERT INTO charge_rules
           (schedule_id, component_code, label, side, calc_type, rate, rounding, is_gst_base, display_order)
         VALUES ($1, 'BROKERAGE', 'Extra', 'BUY', 'PERCENT', 0.1, 'PAISE', false, 90)`,
        [active.id],
      ),
    ).rejects.toMatchObject({ code: '23001' });
  });

  it('freezes a retired schedule', async () => {
    const v1 = await activeSchedule();
    const draft = await createDraft({ adminId: null, name: 'Version 2' });
    await activateSchedule({ adminId: null, id: draft.id });

    const retired = await pool.query('SELECT * FROM charge_schedules WHERE id = $1', [v1.id]);
    expect(retired.rows[0].status).toBe('retired');
    expect(retired.rows[0].effective_to).not.toBeNull();

    await expect(
      pool.query("UPDATE charge_schedules SET notes = 'Changed' WHERE id = $1", [v1.id]),
    ).rejects.toMatchObject({ code: '23001' });

    await expect(
      pool.query('DELETE FROM charge_schedules WHERE id = $1', [v1.id]),
    ).rejects.toMatchObject({ code: '23001' });

    await expect(
      pool.query("UPDATE charge_rules SET label = 'Changed' WHERE schedule_id = $1", [v1.id]),
    ).rejects.toMatchObject({ code: '23001' });
  });

  it('lets a draft be edited and deleted, cascading its rules', async () => {
    const draft = await createDraft({ adminId: null, name: 'Draft to edit' });

    await pool.query(
      "UPDATE charge_rules SET label = 'Brokerage fee' WHERE schedule_id = $1 AND component_code = 'BROKERAGE'",
      [draft.id],
    );
    const edited = await ruleRows(draft.id);
    expect(edited.find((rule) => rule.component_code === 'BROKERAGE').label).toBe('Brokerage fee');

    const { rowCount } = await pool.query('DELETE FROM charge_schedules WHERE id = $1', [draft.id]);
    expect(rowCount).toBe(1);

    const remaining = await ruleRows(draft.id);
    expect(remaining).toHaveLength(0);
  });

  it('enforces the rule CHECKs', async () => {
    const draft = await createDraft({ adminId: null, name: 'Validation draft' });

    const insertRule = (values) =>
      pool.query(
        `INSERT INTO charge_rules
           (schedule_id, component_code, label, side, calc_type, rate, flat_amount,
            min_amount, max_amount, rounding, is_gst_base, display_order)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
        [
          draft.id,
          values.component ?? 'BROKERAGE',
          values.label ?? 'Rule',
          values.side ?? 'BUY',
          values.calcType ?? 'PERCENT',
          values.rate ?? null,
          values.flat ?? null,
          values.min ?? null,
          values.max ?? null,
          'PAISE',
          values.isGstBase ?? false,
          values.order ?? 90,
        ],
      );

    // A percentage needs a rate.
    await expect(insertRule({ order: 91 })).rejects.toMatchObject({ code: '23514' });
    // A negative rate is impossible.
    await expect(insertRule({ rate: -1, order: 92 })).rejects.toMatchObject({ code: '23514' });
    // A FLAT rule needs an amount, and only a percentage may clamp.
    await expect(insertRule({ calcType: 'FLAT', order: 93 })).rejects.toMatchObject({
      code: '23514',
    });
    await expect(
      insertRule({ calcType: 'FLAT', flat: 10, min: 1, order: 94 }),
    ).rejects.toMatchObject({ code: '23514' });
    // min must not exceed max.
    await expect(insertRule({ rate: 0.1, min: 20, max: 5, order: 95 })).rejects.toMatchObject({
      code: '23514',
    });
    // GST is BOTH-only, not its own base, and tied to the GST component.
    await expect(
      insertRule({ component: 'GST', calcType: 'GST', rate: 18, side: 'BUY', order: 96 }),
    ).rejects.toMatchObject({ code: '23514' });
    await expect(
      insertRule({ component: 'GST', calcType: 'GST', rate: 18, isGstBase: true, order: 97 }),
    ).rejects.toMatchObject({ code: '23514' });
    await expect(
      insertRule({ component: 'STT', calcType: 'GST', rate: 18, order: 98 }),
    ).rejects.toMatchObject({ code: '23514' });
    // Unknown component code.
    await expect(insertRule({ component: 'TIP', rate: 0.1, order: 99 })).rejects.toMatchObject({
      code: '23514',
    });
    // Duplicate display order (the seed already uses 1..7).
    await expect(insertRule({ rate: 0.1, order: 1 })).rejects.toMatchObject({ code: '23505' });
    // Duplicate component + side.
    await expect(
      insertRule({ component: 'BROKERAGE', side: 'BOTH', rate: 0.1, order: 89 }),
    ).rejects.toMatchObject({ code: '23505' });
    // Only one GST rule per schedule.
    await expect(
      insertRule({ component: 'GST', calcType: 'GST', rate: 18, side: 'BOTH', order: 88 }),
    ).rejects.toMatchObject({ code: '23505' });
  });
});

describe('schedule lifecycle', () => {
  it('activates a draft, retires the previous one and keeps history intact', async () => {
    const v1 = await activeSchedule();
    const v1Rules = await ruleRows(v1.id);

    const draft = await createDraft({ adminId: null, name: 'Version 2' });
    expect(draft.status).toBe('draft');
    expect(draft.version).toBe(2);

    // Replace the rules with a different STT rate.
    const { updateDraft } = await import('../../src/modules/trading-core/services/chargeSchedule.service.js');
    const updated = await updateDraft({
      adminId: null,
      id: draft.id,
      name: 'Version 2',
      notes: 'Higher STT',
      rules: cloneRules({ STT: { rate: '0.20000000' } }),
    });
    expect(updated.rules.find((rule) => rule.code === 'STT').rate).toBe('0.20000000');

    const before = await computeCharges({ side: 'BUY', quantity: 100, price: '1000.0000' });
    expect(before.totalCharges).toBe('142.2200');

    const activated = await activateSchedule({ adminId: null, id: draft.id });
    expect(activated.status).toBe('active');
    expect(activated.effectiveFrom).not.toBeNull();

    const after = await computeCharges({ side: 'BUY', quantity: 100, price: '1000.0000' });
    expect(after.schedule.version).toBe(2);
    expect(after.totalCharges).toBe('242.2200');

    // The old schedule and its rates are unchanged and still retrievable.
    const { getScheduleById } = await import('../../src/modules/trading-core/services/chargeSchedule.service.js');
    const historical = await getScheduleById(v1.id);
    expect(historical.status).toBe('retired');
    expect(historical.rules.map((rule) => rule.code)).toEqual(
      v1Rules.map((rule) => rule.component_code),
    );
    expect(historical.rules.find((rule) => rule.code === 'BROKERAGE').rate).toBe('0.10000000');
    expect(historical.rules.find((rule) => rule.code === 'STT').rate).toBe('0.10000000');
  });

  it('never returns zero charges when no schedule is active', async () => {
    await truncateChargeTables();
    invalidateScheduleCache();

    await expect(
      computeCharges({ side: 'BUY', quantity: 10, price: '100.0000' }),
    ).rejects.toMatchObject({
      statusCode: 503,
      code: 'CHARGE_SCHEDULE_UNAVAILABLE',
    });
  });

  it('refuses to activate a non-draft or a draft without rules', async () => {
    const active = await activeSchedule();
    await expect(activateSchedule({ adminId: null, id: active.id })).rejects.toMatchObject({
      statusCode: 409,
      code: 'SCHEDULE_NOT_ACTIVATABLE',
    });

    const { rows } = await pool.query(
      `INSERT INTO charge_schedules (segment, version, name)
       VALUES ('EQUITY_DELIVERY', 42, 'Empty draft') RETURNING id`,
    );
    await expect(activateSchedule({ adminId: null, id: rows[0].id })).rejects.toMatchObject({
      statusCode: 400,
      code: 'SCHEDULE_HAS_NO_RULES',
    });
  });

  it('yields exactly one active schedule under parallel activation', async () => {
    const first = await createDraft({ adminId: null, name: 'Parallel A' });
    const second = await createDraft({ adminId: null, name: 'Parallel B' });

    const results = await Promise.allSettled([
      activateSchedule({ adminId: null, id: first.id }),
      activateSchedule({ adminId: null, id: second.id }),
    ]);

    expect(results.map((result) => result.status)).toEqual(['fulfilled', 'fulfilled']);

    const { rows } = await pool.query(
      "SELECT id, version FROM charge_schedules WHERE status = 'active'",
    );
    expect(rows).toHaveLength(1);
    expect([first.id, second.id]).toContain(rows[0].id);

    const retired = await pool.query(
      "SELECT count(*)::int AS count FROM charge_schedules WHERE status = 'retired'",
    );
    expect(retired.rows[0].count).toBe(2);
  });

  it('computeCharges works inside a caller transaction and leaves no side effects on rollback', async () => {
    const before = await pool.query('SELECT count(*)::int AS count FROM charge_schedules');

    await expect(
      withTransaction(async (client) => {
        const result = await computeCharges(client, {
          side: 'BUY',
          quantity: 100,
          price: '1000.0000',
        });
        expect(result.netPayable).toBe('100142.2200');
        expect(result.schedule.version).toBe(1);
        throw new Error('rollback on purpose');
      }),
    ).rejects.toThrow('rollback on purpose');

    const after = await pool.query('SELECT count(*)::int AS count FROM charge_schedules');
    expect(after.rows[0].count).toBe(before.rows[0].count);

    const entries = await pool.query('SELECT count(*)::int AS count FROM admin_audit_log');
    expect(entries.rows[0].count).toBe(0);
  });
});
