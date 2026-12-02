import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from './helpers/app.js';
import { withTransaction } from '../../src/modules/trading-core/db/pool.js';
import * as walletService from '../../src/modules/trading-core/services/wallet.service.js';
import { createBareHostUser, registerUser, uniqueEmail } from './helpers/auth.js';
import { pool, resetDatabase } from './helpers/db.js';

const app = buildApp();

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  // pool is shared for the whole run; never closed by a single file
});

const inTransaction = (fn) => withTransaction(fn);

async function walletOf(userId) {
  const { rows } = await pool.query('SELECT * FROM wallets WHERE user_id = $1', [userId]);
  return rows[0];
}

async function entriesOf(userId) {
  const { rows } = await pool.query(
    `SELECT t.* FROM wallet_transactions t
       JOIN wallets w ON w.id = t.wallet_id
      WHERE w.user_id = $1
      ORDER BY t.created_at, t.id`,
    [userId],
  );
  return rows;
}

async function newUser() {
  const { user } = await registerUser(app, { email: uniqueEmail('wallet') });
  return user;
}

describe('wallet.service registration credit', () => {
  it('creates one wallet and exactly one INITIAL_CREDIT entry', async () => {
    const user = await newUser();
    const wallet = await walletOf(user.id);
    const entries = await entriesOf(user.id);

    expect(wallet.currency.trim()).toBe('INR');
    expect(wallet.available_balance).toBe('1000000.0000');
    expect(wallet.reserved_balance).toBe('0.0000');
    expect(wallet.total_balance).toBe('1000000.0000');

    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      entry_type: 'INITIAL_CREDIT',
      available_delta: '1000000.0000',
      reserved_delta: '0.0000',
      available_after: '1000000.0000',
      reserved_after: '0.0000',
      description: 'Initial virtual balance',
      reference_type: 'system',
    });
    expect(entries[0].idempotency_key).toBe(`initial-credit:${user.id}`);
  });

  it('is safe to call twice and replays the original entry', async () => {
    const user = await newUser();

    const second = await inTransaction((client) =>
      walletService.createWalletWithInitialCredit(client, user.id),
    );

    expect(second.replayed).toBe(true);
    expect(second.wallet.availableBalance).toBe('1000000.0000');
    expect(await entriesOf(user.id)).toHaveLength(1);
  });

  it('getOrCreateWallet heals a user that has no wallet', async () => {
    // A host account that has no wallet yet: exactly the state a pre-existing
    // account is in before the backfill runs.
    const { id: userId } = await createBareHostUser('legacy');

    const created = await walletService.getOrCreateWallet(userId);
    expect(created.availableBalance).toBe('1000000.0000');
    expect(created.totalBalance).toBe('1000000.0000');

    const again = await walletService.getOrCreateWallet(userId);
    expect(again.walletId).toBe(created.walletId);
    expect(await entriesOf(userId)).toHaveLength(1);
  });
});

describe('wallet.service balance math', () => {
  it('keeps exact 4-decimal arithmetic (no float drift)', async () => {
    const user = await newUser();

    await inTransaction((client) =>
      walletService.debit(
        client,
        { userId: user.id },
        { amount: '999999.7000', description: 'Trim' },
      ),
    );
    await inTransaction((client) =>
      walletService.debit(client, { userId: user.id }, { amount: '0.1000', description: 'D1' }),
    );
    const a = await inTransaction((client) =>
      walletService.credit(client, { userId: user.id }, { amount: '0.1000', description: 'C1' }),
    );
    const b = await inTransaction((client) =>
      walletService.credit(client, { userId: user.id }, { amount: '0.2000', description: 'C2' }),
    );

    expect(a.entry.availableAfter).toBe('0.3000');
    expect(b.entry.availableAfter).toBe('0.5000');
    expect((await walletOf(user.id)).available_balance).toBe('0.5000');
    // 0.1 + 0.2 style values never become 0.30000000000000004.
    expect((await walletOf(user.id)).available_balance).not.toMatch(/0000000[1-9]/);
  });

  it('reserves, releases and settles with matching *_after values', async () => {
    const user = await newUser();
    await inTransaction((client) =>
      walletService.debit(
        client,
        { userId: user.id },
        { amount: '999999.0000', description: 'Trim' },
      ),
    ); // available 1.0000

    const reserved = await inTransaction((client) =>
      walletService.reserve(
        client,
        { userId: user.id },
        { amount: '0.6000', description: 'Order reserve' },
      ),
    );
    expect(reserved.entry).toMatchObject({
      entryType: 'ORDER_RESERVE',
      availableDelta: '-0.6000',
      reservedDelta: '0.6000',
      availableAfter: '0.4000',
      reservedAfter: '0.6000',
    });

    const released = await inTransaction((client) =>
      walletService.release(
        client,
        { userId: user.id },
        { amount: '0.1000', description: 'Order release' },
      ),
    );
    expect(released.entry).toMatchObject({
      entryType: 'ORDER_RELEASE',
      availableDelta: '0.1000',
      reservedDelta: '-0.1000',
      availableAfter: '0.5000',
      reservedAfter: '0.5000',
    });

    const settled = await inTransaction((client) =>
      walletService.settle(
        client,
        { userId: user.id },
        {
          reservedAmount: '0.5000',
          availableDelta: '0.0500',
          entryType: 'BUY_SETTLEMENT',
          description: 'Buy settlement',
        },
      ),
    );
    expect(settled.entry).toMatchObject({
      entryType: 'BUY_SETTLEMENT',
      availableDelta: '0.0500',
      reservedDelta: '-0.5000',
      availableAfter: '0.5500',
      reservedAfter: '0.0000',
    });

    const wallet = await walletOf(user.id);
    expect(wallet.available_balance).toBe('0.5500');
    expect(wallet.reserved_balance).toBe('0.0000');
    expect(wallet.total_balance).toBe('0.5500');
  });

  it('rejects invalid amounts and overspending with the standard codes', async () => {
    const user = await newUser();
    const target = { userId: user.id };

    const cases = [
      { amount: '0', code: 'VALIDATION_ERROR' },
      { amount: '0.0000', code: 'VALIDATION_ERROR' },
      { amount: '1.23456', code: 'VALIDATION_ERROR' },
      { amount: 'NaN', code: 'VALIDATION_ERROR' },
      { amount: '1e5', code: 'VALIDATION_ERROR' },
      { amount: '-5.00', code: 'VALIDATION_ERROR' },
      { amount: '100000000000000', code: 'VALIDATION_ERROR' },
      { amount: 500, code: 'VALIDATION_ERROR' },
      { amount: null, code: 'VALIDATION_ERROR' },
    ];

    for (const item of cases) {
      await expect(
        inTransaction((client) =>
          walletService.credit(client, target, { amount: item.amount, description: 'Bad amount' }),
        ),
      ).rejects.toMatchObject({ code: item.code });
    }

    // Reserved money is not spendable.
    await inTransaction((client) =>
      walletService.reserve(client, target, { amount: '10.0000', description: 'Reserve' }),
    );
    await expect(
      inTransaction((client) =>
        walletService.debit(client, target, { amount: '999999.0000', description: 'Too much' }),
      ),
    ).rejects.toMatchObject({ code: 'INSUFFICIENT_FUNDS' });

    await expect(
      inTransaction((client) =>
        walletService.release(client, target, { amount: '10.0001', description: 'Too much' }),
      ),
    ).rejects.toMatchObject({ code: 'RESERVED_FUNDS_MISMATCH' });

    // A settle that would push available below zero is refused.
    await inTransaction((client) =>
      walletService.debit(client, target, { amount: '999980.0000', description: 'Drain' }),
    ); // available 10.0000, reserved 10.0000
    await expect(
      inTransaction((client) =>
        walletService.settle(client, target, {
          reservedAmount: '0',
          availableDelta: '-10.0001',
          description: 'Negative settle',
        }),
      ),
    ).rejects.toMatchObject({ code: 'INSUFFICIENT_FUNDS' });

    await expect(
      inTransaction((client) =>
        walletService.credit(client, target, { amount: '1.0000', description: '' }),
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });

    await expect(
      inTransaction((client) =>
        walletService.credit(client, target, { amount: '1.0000', description: 'x'.repeat(301) }),
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });

    // Nothing above changed the balance: each failed call rolled back.
    const wallet = await walletOf(user.id);
    expect(wallet.available_balance).toBe('10.0000');
    expect(wallet.reserved_balance).toBe('10.0000');
  });
});

describe('wallet.service idempotency', () => {
  it('replays the original entry for the same key and rejects a different payload', async () => {
    const user = await newUser();
    const key = 'adjust-0001';

    const first = await inTransaction((client) =>
      walletService.credit(
        client,
        { userId: user.id },
        {
          amount: '500.0000',
          description: 'Welcome bonus',
          idempotencyKey: key,
        },
      ),
    );
    const second = await inTransaction((client) =>
      walletService.credit(
        client,
        { userId: user.id },
        {
          amount: '500.0000',
          description: 'Welcome bonus',
          idempotencyKey: key,
        },
      ),
    );

    expect(first.replayed).toBe(false);
    expect(second.replayed).toBe(true);
    expect(second.entry.id).toBe(first.entry.id);
    expect((await walletOf(user.id)).available_balance).toBe('1000500.0000');
    expect((await entriesOf(user.id)).filter((e) => e.idempotency_key === key)).toHaveLength(1);

    await expect(
      inTransaction((client) =>
        walletService.credit(
          client,
          { userId: user.id },
          {
            amount: '600.0000',
            description: 'Welcome bonus',
            idempotencyKey: key,
          },
        ),
      ),
    ).rejects.toMatchObject({ code: 'IDEMPOTENCY_KEY_REUSED' });
  });

  it('produces one entry for 10 parallel replays of the same key', async () => {
    const user = await newUser();

    const results = await Promise.all(
      Array.from({ length: 10 }, () =>
        inTransaction((client) =>
          walletService.reserve(
            client,
            { userId: user.id },
            {
              amount: '1000.0000',
              description: 'Parallel reserve',
              idempotencyKey: 'parallel-key',
            },
          ),
        ),
      ),
    );

    expect(results.filter((result) => result.replayed === false)).toHaveLength(1);
    expect(
      (await entriesOf(user.id)).filter((e) => e.idempotency_key === 'parallel-key'),
    ).toHaveLength(1);

    const wallet = await walletOf(user.id);
    expect(wallet.available_balance).toBe('999000.0000');
    expect(wallet.reserved_balance).toBe('1000.0000');
  });
});

describe('wallet.service concurrency and atomicity', () => {
  it('never overspends under 20 parallel reserves', async () => {
    const user = await newUser();
    await inTransaction((client) =>
      walletService.debit(
        client,
        { userId: user.id },
        { amount: '990000.0000', description: 'Trim' },
      ),
    ); // available 10,000

    const results = await Promise.all(
      Array.from({ length: 20 }, (_, index) =>
        inTransaction((client) =>
          walletService.reserve(
            client,
            { userId: user.id },
            {
              amount: '1000.0000',
              description: `Reserve ${index}`,
            },
          ),
        ).then(
          () => ({ ok: true }),
          (error) => ({ ok: false, code: error.code }),
        ),
      ),
    );

    expect(results.filter((result) => result.ok)).toHaveLength(10);
    expect(
      results.filter((result) => !result.ok).every((r) => r.code === 'INSUFFICIENT_FUNDS'),
    ).toBe(true);

    const wallet = await walletOf(user.id);
    expect(wallet.available_balance).toBe('0.0000');
    expect(wallet.reserved_balance).toBe('10000.0000');

    const { rows } = await pool.query(
      `SELECT COALESCE(SUM(available_delta), 0) AS a, COALESCE(SUM(reserved_delta), 0) AS r
         FROM wallet_transactions WHERE wallet_id = $1`,
      [wallet.id],
    );
    expect(rows[0].a).toBe('0.0000');
    expect(rows[0].r).toBe('10000.0000');
  });

  it('never overspends under 20 parallel debits', async () => {
    const user = await newUser();
    await inTransaction((client) =>
      walletService.debit(
        client,
        { userId: user.id },
        { amount: '990000.0000', description: 'Trim' },
      ),
    );

    const results = await Promise.all(
      Array.from({ length: 20 }, (_, index) =>
        inTransaction((client) =>
          walletService.debit(
            client,
            { userId: user.id },
            {
              amount: '1000.0000',
              description: `Debit ${index}`,
            },
          ),
        ).then(
          () => ({ ok: true }),
          (error) => ({ ok: false, code: error.code }),
        ),
      ),
    );

    expect(results.filter((result) => result.ok)).toHaveLength(10);
    expect((await walletOf(user.id)).available_balance).toBe('0.0000');
  });

  it('rolls the balance and the ledger back when the caller rolls back', async () => {
    const user = await newUser();
    const before = await walletOf(user.id);
    const beforeEntries = await entriesOf(user.id);

    await expect(
      withTransaction(async (client) => {
        await walletService.credit(
          client,
          { userId: user.id },
          {
            amount: '42.0000',
            description: 'Will be rolled back',
          },
        );
        throw new Error('caller failed');
      }),
    ).rejects.toThrow('caller failed');

    const after = await walletOf(user.id);
    expect(after.available_balance).toBe(before.available_balance);
    expect(await entriesOf(user.id)).toHaveLength(beforeEntries.length);
  });
});

describe('wallet database guarantees', () => {
  it('rejects UPDATE and DELETE on the ledger and the audit log', async () => {
    const user = await newUser();
    const wallet = await walletOf(user.id);

    await expect(
      pool.query("UPDATE wallet_transactions SET description = 'hacked' WHERE wallet_id = $1", [
        wallet.id,
      ]),
    ).rejects.toThrow(/append-only/);

    await expect(
      pool.query('DELETE FROM wallet_transactions WHERE wallet_id = $1', [wallet.id]),
    ).rejects.toThrow(/append-only/);

    await expect(pool.query('TRUNCATE wallet_transactions CASCADE')).rejects.toThrow(/append-only/);

    await pool.query(
      `INSERT INTO admin_audit_log (action, target_type, details)
       VALUES ('wallet.adjust', 'user', '{}'::jsonb)`,
    );
    await expect(pool.query("UPDATE admin_audit_log SET action = 'changed'")).rejects.toThrow(
      /append-only/,
    );
    await expect(pool.query('DELETE FROM admin_audit_log')).rejects.toThrow(/append-only/);
    await expect(pool.query('TRUNCATE admin_audit_log CASCADE')).rejects.toThrow(/append-only/);
  });

  it('rejects a negative balance even when the service is bypassed', async () => {
    const user = await newUser();

    await expect(
      pool.query('UPDATE wallets SET available_balance = -1 WHERE user_id = $1', [user.id]),
    ).rejects.toThrow(/check constraint/i);

    await expect(
      pool.query('UPDATE wallets SET reserved_balance = -0.0001 WHERE user_id = $1', [user.id]),
    ).rejects.toThrow(/check constraint/i);

    await expect(
      pool.query(
        `INSERT INTO wallets (user_id, currency, available_balance)
         VALUES ($1, 'INR', -5)`,
        [user.id],
      ),
    ).rejects.toThrow(/duplicate key|check constraint/i);

    // An entry that would leave available_after negative is refused too.
    const wallet = await walletOf(user.id);
    await expect(
      pool.query(
        `INSERT INTO wallet_transactions
           (wallet_id, entry_type, available_delta, reserved_delta, available_after, reserved_after, description)
         VALUES ($1, 'ADMIN_DEBIT', -1, 0, -1, 0, 'bypass')`,
        [wallet.id],
      ),
    ).rejects.toThrow(/check constraint/i);

    // An entry that moves nothing is refused.
    await expect(
      pool.query(
        `INSERT INTO wallet_transactions
           (wallet_id, entry_type, available_delta, reserved_delta, available_after, reserved_after, description)
         VALUES ($1, 'ADMIN_CREDIT', 0, 0, 1000000, 0, 'noop')`,
        [wallet.id],
      ),
    ).rejects.toThrow(/check constraint/i);
  });
});

describe('wallet backfill', () => {
  it('creates wallets for users without one and is idempotent', async () => {
    // Settle any accounts the host fixture left walletless, so the counts below
    // measure only the two accounts this test creates.
    await walletService.backfillWallets();

    const created = [
      await createBareHostUser('backfill'),
      await createBareHostUser('backfill2'),
    ];

    const first = await walletService.backfillWallets();
    expect(first.walletsCreated).toBe(2);

    const second = await walletService.backfillWallets();
    expect(second.walletsCreated).toBe(0);
    expect(second.usersChecked).toBe(0);

    for (const row of created) {
      const entries = await entriesOf(row.id);
      expect(entries).toHaveLength(1);
      expect(entries[0].entry_type).toBe('INITIAL_CREDIT');
      expect(entries[0].available_after).toBe('1000000.0000');
    }
  });
});
