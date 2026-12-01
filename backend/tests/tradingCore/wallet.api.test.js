import { authHeaders } from './helpers/auth.js';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from './helpers/app.js';
import { createAdmin, registerUser, uniqueEmail } from './helpers/auth.js';
import { pool, resetDatabase } from './helpers/db.js';

const app = buildApp();

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  // pool is shared for the whole run; never closed by a single file
});

const auth = authHeaders;

async function balanceOf(userId) {
  const { rows } = await pool.query(
    'SELECT available_balance, reserved_balance, total_balance FROM wallets WHERE user_id = $1',
    [userId],
  );
  return rows[0];
}

describe('GET /api/wallet', () => {
  it('requires authentication', async () => {
    const response = await request(app).get('/api/wallet');
    expect(response.status).toBe(401);
    // The host's session middleware answers first: it owns the 401 envelope.
    expect(response.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('returns the balance as decimal strings', async () => {
    const { accessToken } = await registerUser(app);

    const response = await request(app).get('/api/wallet').set(auth(accessToken));

    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({
      currency: 'INR',
      availableBalance: '1000000.0000',
      reservedBalance: '0.0000',
      totalBalance: '1000000.0000',
    });
    expect(typeof response.body.data.walletId).toBe('string');
    expect(Number.isNaN(Date.parse(response.body.data.updatedAt))).toBe(false);
    // Never a JSON number.
    expect(typeof response.body.data.availableBalance).toBe('string');
  });

  it('never exposes another user’s wallet', async () => {
    const first = await registerUser(app);
    const second = await registerUser(app);

    const admin = await createAdmin(app);
    await request(app)
      .post(`/api/admin/users/${second.user.id}/wallet/adjust`)
      .set(auth(admin.accessToken))
      .send({ direction: 'credit', amount: '250.0000', reason: 'Top-up for test' })
      .expect(200);

    const mine = await request(app).get('/api/wallet').set(auth(first.accessToken));
    const theirs = await request(app).get('/api/wallet').set(auth(second.accessToken));

    expect(mine.body.data.availableBalance).toBe('1000000.0000');
    expect(theirs.body.data.availableBalance).toBe('1000250.0000');
    expect(mine.body.data.walletId).not.toBe(theirs.body.data.walletId);
  });
});

describe('GET /api/wallet/transactions', () => {
  it('pages newest-first with meta and a stable (created_at, id) order', async () => {
    const { accessToken, user } = await registerUser(app);
    const admin = await createAdmin(app);

    for (const amount of ['10.0000', '20.0000', '30.0000']) {
      await request(app)
        .post(`/api/admin/users/${user.id}/wallet/adjust`)
        .set(auth(admin.accessToken))
        .send({ direction: 'credit', amount, reason: `Add ${amount}` })
        .expect(200);
    }

    const page = await request(app)
      .get('/api/wallet/transactions?page=1&pageSize=2')
      .set(auth(accessToken));

    expect(page.status).toBe(200);
    expect(page.body.data).toHaveLength(2);
    expect(page.body.meta).toEqual({ page: 1, pageSize: 2, total: 4 });
    expect(page.body.data[0].entryType).toBe('ADMIN_CREDIT');
    expect(page.body.data[0].description).toBe('Add 30.0000');
    expect(page.body.data[0].availableDelta).toBe('30.0000');
    expect(page.body.data[0].availableAfter).toBe('1000060.0000');
    // Decimal strings throughout.
    expect(typeof page.body.data[0].reservedDelta).toBe('string');

    const second = await request(app)
      .get('/api/wallet/transactions?page=2&pageSize=2')
      .set(auth(accessToken));
    expect(second.body.data).toHaveLength(2);
    expect(second.body.data[1].entryType).toBe('INITIAL_CREDIT');

    const ascending = await request(app)
      .get('/api/wallet/transactions?order=asc&pageSize=50')
      .set(auth(accessToken));
    expect(ascending.body.data.map((entry) => entry.entryType)).toEqual([
      'INITIAL_CREDIT',
      'ADMIN_CREDIT',
      'ADMIN_CREDIT',
      'ADMIN_CREDIT',
    ]);
  });

  it('filters by type group and by date range', async () => {
    const { accessToken, user } = await registerUser(app);
    const admin = await createAdmin(app);
    await request(app)
      .post(`/api/admin/users/${user.id}/wallet/adjust`)
      .set(auth(admin.accessToken))
      .send({ direction: 'debit', amount: '100.0000', reason: 'Correction' })
      .expect(200);

    const removed = await request(app)
      .get('/api/wallet/transactions?types=ADMIN_DEBIT')
      .set(auth(accessToken));
    expect(removed.body.data).toHaveLength(1);
    expect(removed.body.data[0].entryType).toBe('ADMIN_DEBIT');
    expect(removed.body.data[0].availableDelta).toBe('-100.0000');
    expect(removed.body.data[0].availableAfter).toBe('999900.0000');

    const added = await request(app)
      .get('/api/wallet/transactions?types=INITIAL_CREDIT,ADMIN_CREDIT')
      .set(auth(accessToken));
    expect(added.body.data).toHaveLength(1);

    const inRange = await request(app)
      .get('/api/wallet/transactions?from=2024-01-01&to=2028-12-31')
      .set(auth(accessToken));
    expect(inRange.body.data).toHaveLength(2);

    const outOfRange = await request(app)
      .get('/api/wallet/transactions?to=2000-01-01')
      .set(auth(accessToken));
    expect(outOfRange.body.data).toHaveLength(0);
    expect(outOfRange.body.meta.total).toBe(0);
  });

  it('validates types, dates, page sizes and ranges', async () => {
    const { accessToken } = await registerUser(app);

    const badType = await request(app)
      .get('/api/wallet/transactions?types=DIVIDEND')
      .set(auth(accessToken));
    expect(badType.status).toBe(400);
    expect(badType.body.error.code).toBe('VALIDATION_ERROR');

    const badDate = await request(app)
      .get('/api/wallet/transactions?from=2026-02-31')
      .set(auth(accessToken));
    expect(badDate.status).toBe(400);

    const reversed = await request(app)
      .get('/api/wallet/transactions?from=2026-05-01&to=2026-04-01')
      .set(auth(accessToken));
    expect(reversed.status).toBe(400);

    const tooWide = await request(app)
      .get('/api/wallet/transactions?from=2015-01-01&to=2026-01-01')
      .set(auth(accessToken));
    expect(tooWide.status).toBe(400);

    const tooBig = await request(app)
      .get('/api/wallet/transactions?pageSize=51')
      .set(auth(accessToken));
    expect(tooBig.status).toBe(400);
  });
});

describe('admin wallet endpoints', () => {
  it('forbids non-admins', async () => {
    const { accessToken, user } = await registerUser(app);

    const response = await request(app)
      .get(`/api/admin/users/${user.id}/wallet`)
      .set(auth(accessToken));

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('FORBIDDEN');
  });

  it('returns balances plus the 10 latest entries', async () => {
    const target = await registerUser(app);
    const admin = await createAdmin(app);

    for (let index = 0; index < 12; index += 1) {
      await request(app)
        .post(`/api/admin/users/${target.user.id}/wallet/adjust`)
        .set(auth(admin.accessToken))
        .send({ direction: 'credit', amount: '1.0000', reason: `Top-up ${index}` })
        .expect(200);
    }

    const response = await request(app)
      .get(`/api/admin/users/${target.user.id}/wallet`)
      .set(auth(admin.accessToken));

    expect(response.status).toBe(200);
    expect(response.body.data.wallet.availableBalance).toBe('1000012.0000');
    expect(response.body.data.transactions).toHaveLength(10);
    expect(response.body.data.transactions[0].availableAfter).toBe('1000012.0000');

    const missing = await request(app)
      .get('/api/admin/users/00000000-0000-4000-8000-000000000000/wallet')
      .set(auth(admin.accessToken));
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe('WALLET_NOT_FOUND');
  });

  it('credits and debits with an audit row and an idempotent replay', async () => {
    const target = await registerUser(app);
    const admin = await createAdmin(app);
    const url = `/api/admin/users/${target.user.id}/wallet/adjust`;

    const credit = await request(app).post(url).set(auth(admin.accessToken)).send({
      direction: 'credit',
      amount: '5000.00',
      reason: 'Prize',
      idempotencyKey: 'prize-0001',
    });

    expect(credit.status).toBe(200);
    expect(credit.body.data.replayed).toBe(false);
    expect(credit.body.data.wallet.availableBalance).toBe('1005000.0000');
    expect(credit.body.data.entry).toMatchObject({
      entryType: 'ADMIN_CREDIT',
      availableDelta: '5000.0000',
      availableAfter: '1005000.0000',
      description: 'Prize',
      referenceType: 'admin_adjustment',
    });

    const replay = await request(app).post(url).set(auth(admin.accessToken)).send({
      direction: 'credit',
      amount: '5000.00',
      reason: 'Prize',
      idempotencyKey: 'prize-0001',
    });
    expect(replay.status).toBe(200);
    expect(replay.body.data.replayed).toBe(true);
    expect(replay.body.data.entry.id).toBe(credit.body.data.entry.id);
    expect((await balanceOf(target.user.id)).available_balance).toBe('1005000.0000');

    const conflict = await request(app).post(url).set(auth(admin.accessToken)).send({
      direction: 'credit',
      amount: '6000.00',
      reason: 'Prize',
      idempotencyKey: 'prize-0001',
    });
    expect(conflict.status).toBe(409);
    expect(conflict.body.error.code).toBe('IDEMPOTENCY_KEY_REUSED');

    // The header form works too.
    const viaHeader = await request(app)
      .post(url)
      .set(auth(admin.accessToken))
      .set('Idempotency-Key', 'header-key-0001')
      .send({ direction: 'debit', amount: '500.00', reason: 'Fee reversal' });
    expect(viaHeader.status).toBe(200);
    expect(viaHeader.body.data.entry.availableDelta).toBe('-500.0000');
    expect((await balanceOf(target.user.id)).available_balance).toBe('1004500.0000');

    const audit = await pool.query(
      "SELECT action, target_id, details FROM admin_audit_log WHERE action = 'wallet.adjust' ORDER BY created_at",
    );
    expect(audit.rowCount).toBe(2);
    expect(audit.rows[0]).toMatchObject({
      target_id: target.user.id,
      details: { direction: 'credit', amount: '5000.0000', reason: 'Prize' },
    });
    expect(audit.rows[0].details.entryId).toBe(credit.body.data.entry.id);
  });

  it('refuses overspending, the per-adjustment cap and non-string amounts', async () => {
    const target = await registerUser(app);
    const admin = await createAdmin(app);
    const url = `/api/admin/users/${target.user.id}/wallet/adjust`;

    const overspend = await request(app)
      .post(url)
      .set(auth(admin.accessToken))
      .send({ direction: 'debit', amount: '2000000.0000', reason: 'Too much' });
    expect(overspend.status).toBe(409);
    expect(overspend.body.error.code).toBe('INSUFFICIENT_FUNDS');
    expect((await balanceOf(target.user.id)).available_balance).toBe('1000000.0000');

    const cap = await request(app)
      .post(url)
      .set(auth(admin.accessToken))
      .send({ direction: 'credit', amount: '10000001.0000', reason: 'Cap' });
    expect(cap.status).toBe(400);
    expect(cap.body.error.code).toBe('VALIDATION_ERROR');

    const numeric = await request(app)
      .post(url)
      .set(auth(admin.accessToken))
      .send({ direction: 'credit', amount: 5000, reason: 'Number not string' });
    expect(numeric.status).toBe(400);
    expect(numeric.body.error.code).toBe('VALIDATION_ERROR');

    const shortReason = await request(app)
      .post(url)
      .set(auth(admin.accessToken))
      .send({ direction: 'credit', amount: '10.0000', reason: 'ab' });
    expect(shortReason.status).toBe(400);

    const badDirection = await request(app)
      .post(url)
      .set(auth(admin.accessToken))
      .send({ direction: 'transfer', amount: '10.0000', reason: 'Invalid' });
    expect(badDirection.status).toBe(400);

    const unknownUser = await request(app)
      .post('/api/admin/users/00000000-0000-4000-8000-000000000000/wallet/adjust')
      .set(auth(admin.accessToken))
      .send({ direction: 'credit', amount: '10.0000', reason: 'Nobody' });
    expect(unknownUser.status).toBe(404);
  });
});

describe('admin initial-balance setting', () => {
  it('reads, updates for future registrations and audits the change', async () => {
    const admin = await createAdmin(app);
    const existing = await registerUser(app);

    const initial = await request(app)
      .get('/api/admin/settings/initial-balance')
      .set(auth(admin.accessToken));
    expect(initial.status).toBe(200);
    expect(initial.body.data).toMatchObject({ amount: '1000000.0000', currency: 'INR' });

    const updated = await request(app)
      .put('/api/admin/settings/initial-balance')
      .set(auth(admin.accessToken))
      .send({ amount: '250000.0000' });
    expect(updated.status).toBe(200);
    expect(updated.body.data.amount).toBe('250000.0000');
    expect(updated.body.data.updatedBy).toBe(admin.id);

    const fresh = await registerUser(app);
    expect((await balanceOf(fresh.user.id)).available_balance).toBe('250000.0000');
    expect((await balanceOf(existing.user.id)).available_balance).toBe('1000000.0000');

    const audit = await pool.query(
      "SELECT details FROM admin_audit_log WHERE action = 'settings.initial_balance'",
    );
    expect(audit.rowCount).toBe(1);
    expect(audit.rows[0].details).toMatchObject({
      previousAmount: '1000000.0000',
      amount: '250000.0000',
    });
  });

  it('validates the configured amount', async () => {
    const admin = await createAdmin(app);
    const url = '/api/admin/settings/initial-balance';

    for (const amount of ['0', '-1000', '100000000.0001', '1000000000000000', 5000, '1.23456']) {
      const response = await request(app).put(url).set(auth(admin.accessToken)).send({ amount });
      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
    }

    const nonAdmin = await registerUser(app);
    const forbidden = await request(app).get(url).set(auth(nonAdmin.accessToken));
    expect(forbidden.status).toBe(403);
  });
});

describe('wallet reconciliation endpoint', () => {
  it('reports a healthy ledger', async () => {
    const { user } = await registerUser(app);
    const admin = await createAdmin(app);
    await request(app)
      .post(`/api/admin/users/${user.id}/wallet/adjust`)
      .set(auth(admin.accessToken))
      .send({ direction: 'credit', amount: '1.0000', reason: 'Reconcile check' })
      .expect(200);

    const response = await request(app)
      .get('/api/admin/wallets/reconcile')
      .set(auth(admin.accessToken));

    expect(response.status).toBe(200);
    expect(response.body.data.ok).toBe(true);
    expect(response.body.data.walletsChecked).toBeGreaterThanOrEqual(1);
    expect(response.body.data.problems).toEqual([]);
  });

  it('is admin-only', async () => {
    const { accessToken } = await registerUser(app, { email: uniqueEmail('notadmin') });
    const response = await request(app).get('/api/admin/wallets/reconcile').set(auth(accessToken));
    expect(response.status).toBe(403);
  });
});
