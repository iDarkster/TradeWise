import { authHeaders } from './helpers/auth.js';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from './helpers/app.js';
import { createAdmin, registerUser } from './helpers/auth.js';
import { pool, resetDatabase } from './helpers/db.js';
import { createInstrument } from './helpers/market.js';

const app = buildApp();
const auth = authHeaders;

const BROKERAGE = {
  componentCode: 'BROKERAGE',
  label: 'Brokerage',
  side: 'BOTH',
  calcType: 'PERCENT',
  rate: '0.10000000',
  minAmount: '5.0000',
  maxAmount: '20.0000',
  rounding: 'PAISE',
  isGstBase: true,
  displayOrder: 1,
};

const GST = {
  componentCode: 'GST',
  label: 'GST',
  side: 'BOTH',
  calcType: 'GST',
  rate: '18.00000000',
  rounding: 'PAISE',
  isGstBase: false,
  displayOrder: 2,
};

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  // pool is shared for the whole run; never closed by a single file
});

function toInput(rule, overrides = {}) {
  return {
    componentCode: rule.code,
    label: rule.label,
    side: rule.side,
    calcType: rule.calcType,
    ...(rule.rate === null ? {} : { rate: rule.rate }),
    ...(rule.flatAmount === null ? {} : { flatAmount: rule.flatAmount }),
    ...(rule.minAmount === null ? {} : { minAmount: rule.minAmount }),
    ...(rule.maxAmount === null ? {} : { maxAmount: rule.maxAmount }),
    rounding: rule.rounding,
    isGstBase: rule.isGstBase,
    displayOrder: rule.displayOrder,
    ...overrides,
  };
}

async function activeScheduleId() {
  const { rows } = await pool.query(
    "SELECT id FROM charge_schedules WHERE status = 'active' ORDER BY version DESC LIMIT 1",
  );
  return rows[0].id;
}

describe('admin charge schedule access control', () => {
  it('requires authentication and the admin role', async () => {
    const anonymous = await request(app).get('/api/admin/charges/schedules');
    expect(anonymous.status).toBe(401);

    const learner = await registerUser(app);
    const forbidden = await request(app)
      .get('/api/admin/charges/schedules')
      .set(auth(learner.accessToken));
    expect(forbidden.status).toBe(403);
    expect(forbidden.body.error.code).toBe('FORBIDDEN');

    const createForbidden = await request(app)
      .post('/api/admin/charges/schedules')
      .set(auth(learner.accessToken))
      .send({ name: 'Nope' });
    expect(createForbidden.status).toBe(403);
  });
});

describe('admin charge schedule listing', () => {
  it('lists schedules with rule counts and reads one by id', async () => {
    const admin = await createAdmin(app);
    const id = await activeScheduleId();

    const list = await request(app)
      .get('/api/admin/charges/schedules')
      .set(auth(admin.accessToken));

    expect(list.status).toBe(200);
    expect(list.body.data).toHaveLength(1);
    expect(list.body.data[0]).toMatchObject({
      id,
      segment: 'EQUITY_DELIVERY',
      version: 1,
      status: 'active',
      ruleCount: 7,
      createdBy: null,
    });

    const detail = await request(app)
      .get(`/api/admin/charges/schedules/${id}`)
      .set(auth(admin.accessToken));
    expect(detail.status).toBe(200);
    expect(detail.body.data.rules).toHaveLength(7);

    const missing = await request(app)
      .get('/api/admin/charges/schedules/00000000-0000-4000-8000-000000000000')
      .set(auth(admin.accessToken));
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe('CHARGE_SCHEDULE_NOT_FOUND');

    const filtered = await request(app)
      .get('/api/admin/charges/schedules?status=draft')
      .set(auth(admin.accessToken));
    expect(filtered.body.data).toEqual([]);
  });
});

describe('admin charge schedule lifecycle', () => {
  it('clones, edits, previews and activates a draft; estimates follow the new schedule', async () => {
    const admin = await createAdmin(app);
    const learner = await registerUser(app);
    const instrument = await createInstrument({ symbol: 'ADMCO' });
    const v1Id = await activeScheduleId();

    const v1 = await request(app)
      .get(`/api/admin/charges/schedules/${v1Id}`)
      .set(auth(admin.accessToken));
    const v1Rules = v1.body.data.rules;

    const created = await request(app)
      .post('/api/admin/charges/schedules')
      .set(auth(admin.accessToken))
      .send({ name: 'Version 2', notes: 'Adjusted STT' });

    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({
      version: 2,
      name: 'Version 2',
      status: 'draft',
      effectiveFrom: null,
    });
    expect(created.body.data.rules).toHaveLength(7);
    const draftId = created.body.data.id;

    const rules = created.body.data.rules.map((rule) =>
      rule.code === 'STT' ? toInput(rule, { rate: '0.20000000' }) : toInput(rule),
    );

    const updated = await request(app)
      .put(`/api/admin/charges/schedules/${draftId}`)
      .set(auth(admin.accessToken))
      .send({ name: 'Version 2 (edited)', rules });

    expect(updated.status).toBe(200);
    expect(updated.body.data.name).toBe('Version 2 (edited)');
    expect(updated.body.data.rules.find((rule) => rule.code === 'STT').rate).toBe('0.20000000');

    const preview = await request(app)
      .post('/api/admin/charges/preview')
      .set(auth(admin.accessToken))
      .send({ scheduleId: draftId, side: 'BUY', quantity: 100, price: '1000.0000' });
    expect(preview.status).toBe(200);
    expect(preview.body.data.totalCharges).toBe('242.2200');
    expect(preview.body.data.netPayable).toBe('100242.2200');
    expect(preview.body.data.schedule.version).toBe(2);

    const beforeActivation = await request(app)
      .post('/api/charges/estimate')
      .set(auth(learner.accessToken))
      .send({ instrumentId: instrument.id, side: 'BUY', quantity: 100, price: '1000.0000' });
    expect(beforeActivation.body.data.totalCharges).toBe('142.2200');

    const activated = await request(app)
      .post(`/api/admin/charges/schedules/${draftId}/activate`)
      .set(auth(admin.accessToken))
      .send({});
    expect(activated.status).toBe(200);
    expect(activated.body.data.status).toBe('active');

    const afterActivation = await request(app)
      .post('/api/charges/estimate')
      .set(auth(learner.accessToken))
      .send({ instrumentId: instrument.id, side: 'BUY', quantity: 100, price: '1000.0000' });
    expect(afterActivation.body.data.totalCharges).toBe('242.2200');
    expect(afterActivation.body.data.schedule.version).toBe(2);

    // The old schedule is retired, unchanged, and still retrievable.
    const historical = await request(app)
      .get(`/api/admin/charges/schedules/${v1Id}`)
      .set(auth(admin.accessToken));
    expect(historical.status).toBe(200);
    expect(historical.body.data.status).toBe('retired');
    expect(historical.body.data.rules).toEqual(v1Rules);

    const list = await request(app)
      .get('/api/admin/charges/schedules')
      .set(auth(admin.accessToken));
    expect(list.body.data.map((schedule) => schedule.status)).toEqual(['active', 'retired']);

    const audits = await pool.query(
      "SELECT action, target_id, details FROM admin_audit_log WHERE target_type = 'charge_schedule' ORDER BY created_at, action",
    );
    expect(audits.rows.map((row) => row.action).sort()).toEqual([
      'charges.schedule.activate',
      'charges.schedule.create',
      'charges.schedule.update',
    ]);
    const activation = audits.rows.find((row) => row.action === 'charges.schedule.activate');
    expect(activation.target_id).toBe(draftId);
    expect(activation.details).toMatchObject({
      version: 2,
      retiredScheduleId: v1Id,
      retiredVersion: 1,
    });
    expect(JSON.stringify(audits.rows)).not.toMatch(/password|token|secret/i);
  });

  it('creates a draft from explicit rules and previews the default active schedule', async () => {
    const admin = await createAdmin(app);

    const created = await request(app)
      .post('/api/admin/charges/schedules')
      .set(auth(admin.accessToken))
      .send({ name: 'Flat fee test', rules: [BROKERAGE, GST] });
    expect(created.status).toBe(201);
    expect(created.body.data.rules).toHaveLength(2);

    const preview = await request(app)
      .post('/api/admin/charges/preview')
      .set(auth(admin.accessToken))
      .send({ side: 'SELL', quantity: 10, price: '100.0000' });
    expect(preview.status).toBe(200);
    expect(preview.body.data.schedule.version).toBe(1);
    expect(preview.body.data.netProceeds).toBeDefined();

    const copied = await request(app)
      .post('/api/admin/charges/schedules')
      .set(auth(admin.accessToken))
      .send({ name: 'Copied', copyFromScheduleId: created.body.data.id });
    expect(copied.status).toBe(201);
    expect(copied.body.data.rules).toHaveLength(2);
  });

  it('deletes only drafts', async () => {
    const admin = await createAdmin(app);
    const draft = await request(app)
      .post('/api/admin/charges/schedules')
      .set(auth(admin.accessToken))
      .send({ name: 'Throwaway' });

    const removed = await request(app)
      .delete(`/api/admin/charges/schedules/${draft.body.data.id}`)
      .set(auth(admin.accessToken));
    expect(removed.status).toBe(200);
    expect(removed.body.data.deleted).toBe(true);

    const gone = await request(app)
      .get(`/api/admin/charges/schedules/${draft.body.data.id}`)
      .set(auth(admin.accessToken));
    expect(gone.status).toBe(404);

    const activeId = await activeScheduleId();
    const refused = await request(app)
      .delete(`/api/admin/charges/schedules/${activeId}`)
      .set(auth(admin.accessToken));
    expect(refused.status).toBe(409);
    expect(refused.body.error.code).toBe('SCHEDULE_NOT_EDITABLE');
  });

  it('refuses to edit or re-activate a live schedule', async () => {
    const admin = await createAdmin(app);
    const activeId = await activeScheduleId();

    const put = await request(app)
      .put(`/api/admin/charges/schedules/${activeId}`)
      .set(auth(admin.accessToken))
      .send({ rules: [BROKERAGE, GST] });
    expect(put.status).toBe(409);
    expect(put.body.error.code).toBe('SCHEDULE_NOT_EDITABLE');

    const activate = await request(app)
      .post(`/api/admin/charges/schedules/${activeId}/activate`)
      .set(auth(admin.accessToken))
      .send({});
    expect(activate.status).toBe(409);
    expect(activate.body.error.code).toBe('SCHEDULE_NOT_ACTIVATABLE');
  });

  it('serialises two concurrent activations to one active schedule', async () => {
    const admin = await createAdmin(app);

    const first = await request(app)
      .post('/api/admin/charges/schedules')
      .set(auth(admin.accessToken))
      .send({ name: 'Race A' });
    const second = await request(app)
      .post('/api/admin/charges/schedules')
      .set(auth(admin.accessToken))
      .send({ name: 'Race B' });

    const [a, b] = await Promise.all([
      request(app)
        .post(`/api/admin/charges/schedules/${first.body.data.id}/activate`)
        .set(auth(admin.accessToken))
        .send({}),
      request(app)
        .post(`/api/admin/charges/schedules/${second.body.data.id}/activate`)
        .set(auth(admin.accessToken))
        .send({}),
    ]);

    expect([a.status, b.status]).toEqual([200, 200]);

    const { rows } = await pool.query(
      "SELECT count(*)::int AS count FROM charge_schedules WHERE status = 'active'",
    );
    expect(rows[0].count).toBe(1);
  });
});

describe('admin charge rule validation', () => {
  const cases = [
    ['a JSON number rate', [{ ...BROKERAGE, rate: 0.1 }, GST]],
    ['a duplicate component and side', [BROKERAGE, { ...BROKERAGE, displayOrder: 3 }, GST]],
    ['a GST rule on one side', [BROKERAGE, { ...GST, side: 'BUY' }]],
    ['an excessive percentage', [{ ...BROKERAGE, rate: '6.00000000' }, GST]],
    ['too many rate decimals', [{ ...BROKERAGE, rate: '0.100000001' }, GST]],
    ['a duplicate display order', [BROKERAGE, { ...GST, displayOrder: 1 }]],
    ['an empty rule set', []],
    ['min above max', [{ ...BROKERAGE, minAmount: '30.0000', maxAmount: '20.0000' }, GST]],
    [
      'a minimum on a flat rule',
      [
        {
          ...BROKERAGE,
          calcType: 'FLAT',
          rate: undefined,
          flatAmount: '10.0000',
          minAmount: '1.0000',
        },
        GST,
      ],
    ],
    ['an over-long label', [{ ...BROKERAGE, label: 'x'.repeat(81) }, GST]],
    ['an unknown component', [{ ...BROKERAGE, componentCode: 'TIP' }, GST]],
    ['a GST rule that is its own base', [BROKERAGE, { ...GST, isGstBase: true }]],
  ];

  it.each(cases)('rejects %s', async (_label, rules) => {
    const admin = await createAdmin(app);

    const response = await request(app)
      .post('/api/admin/charges/schedules')
      .set(auth(admin.accessToken))
      .send({ name: 'Invalid', rules });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');

    const { rows } = await pool.query('SELECT count(*)::int AS count FROM charge_schedules');
    expect(rows[0].count).toBe(1);
  });

  it('rejects rules and copyFromScheduleId together, and a missing name', async () => {
    const admin = await createAdmin(app);
    const activeId = await activeScheduleId();

    const both = await request(app)
      .post('/api/admin/charges/schedules')
      .set(auth(admin.accessToken))
      .send({ name: 'Both', rules: [BROKERAGE, GST], copyFromScheduleId: activeId });
    expect(both.status).toBe(400);

    const noName = await request(app)
      .post('/api/admin/charges/schedules')
      .set(auth(admin.accessToken))
      .send({ rules: [BROKERAGE, GST] });
    expect(noName.status).toBe(400);

    const noRulesUpdate = await request(app)
      .put(`/api/admin/charges/schedules/${activeId}`)
      .set(auth(admin.accessToken))
      .send({ name: 'No rules' });
    expect(noRulesUpdate.status).toBe(400);
  });
});
