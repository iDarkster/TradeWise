import { authHeaders } from './helpers/auth.js';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from './helpers/app.js';
import { createAdmin, registerUser } from './helpers/auth.js';
import { pool, resetDatabase } from './helpers/db.js';
import { reconcileWallets } from '../../src/modules/trading-core/services/walletReconciliation.service.js';

const app = buildApp();

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  // pool is shared for the whole run; never closed by a single file
});

async function seededUser() {
  const { user, accessToken } = await registerUser(app);
  const admin = await createAdmin(app);
  await request(app)
    .post(`/api/admin/users/${user.id}/wallet/adjust`)
    .set(authHeaders(admin.accessToken))
    .send({ direction: 'credit', amount: '1234.5678', reason: 'Reconcile seed' })
    .expect(200);
  return { user, accessToken };
}

async function withTriggersDisabled(fn) {
  const client = await pool.connect();
  try {
    await client.query('ALTER TABLE wallet_transactions DISABLE TRIGGER USER');
    try {
      await fn(client);
    } finally {
      await client.query('ALTER TABLE wallet_transactions ENABLE TRIGGER USER');
    }
  } finally {
    client.release();
  }
}

describe('wallet reconciliation', () => {
  it('passes on healthy data', async () => {
    await seededUser();

    const result = await reconcileWallets();

    expect(result.ok).toBe(true);
    // The admin helper inserts its row directly, so only the registered user has a wallet.
    expect(result.walletsChecked).toBe(1);
    expect(result.problems).toEqual([]);
  });

  it('detects a tampered wallet balance', async () => {
    const { user } = await seededUser();

    await pool.query(
      'UPDATE wallets SET available_balance = available_balance + 1 WHERE user_id = $1',
      [user.id],
    );

    const result = await reconcileWallets();

    expect(result.ok).toBe(false);
    expect(result.problems.map((problem) => problem.type)).toEqual(
      expect.arrayContaining(['WALLET_BALANCE_MISMATCH', 'WALLET_LAST_ENTRY_MISMATCH']),
    );
  });

  it('detects a missing ledger entry', async () => {
    const { user } = await seededUser();

    await withTriggersDisabled(async (client) => {
      await client.query(
        `DELETE FROM wallet_transactions
          WHERE id = (
            SELECT t.id FROM wallet_transactions t
              JOIN wallets w ON w.id = t.wallet_id
             WHERE w.user_id = $1
             ORDER BY t.created_at DESC, t.id DESC
             LIMIT 1
          )`,
        [user.id],
      );
    });

    const result = await reconcileWallets();

    expect(result.ok).toBe(false);
    expect(result.problems.some((problem) => problem.type === 'WALLET_BALANCE_MISMATCH')).toBe(
      true,
    );
  });

  it('detects a broken chain', async () => {
    const { user } = await seededUser();

    await withTriggersDisabled(async (client) => {
      // Rewrite the last entry's available_after: the balance still matches the
      // sum of deltas for that entry but the chain no longer adds up.
      await client.query(
        `UPDATE wallet_transactions
            SET available_after = available_after + 5
          WHERE id = (
            SELECT t.id FROM wallet_transactions t
              JOIN wallets w ON w.id = t.wallet_id
             WHERE w.user_id = $1
             ORDER BY t.created_at DESC, t.id DESC
             LIMIT 1
          )`,
        [user.id],
      );
    });

    const result = await reconcileWallets();

    expect(result.ok).toBe(false);
    expect(result.problems.some((problem) => problem.type === 'LEDGER_CHAIN_BROKEN')).toBe(true);
  });
});
