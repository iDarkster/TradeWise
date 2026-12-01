import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from './helpers/app.js';
import { withTransaction } from '../../src/modules/trading-core/db/pool.js';
import { setMarketStatusOverride } from '../../src/modules/trading-core/services/marketData/marketClock.service.js';
import * as walletService from '../../src/modules/trading-core/services/wallet.service.js';
import { Decimal } from '../../src/modules/trading-core/utils/money.js';
import { registerUser, uniqueEmail } from './helpers/auth.js';
import { resetDatabase } from './helpers/db.js';
import { newClientOrderId, place, preview, seedInstrument, walletFor } from './helpers/trading.js';

/**
 * H1 regression cover: the isPositive/isNegative -> greaterThan/lessThan guard
 * rewrite must not turn a legitimate ZERO resulting balance into a rejection.
 * A guard on a RESULT may reject only negatives; a guard on an INPUT still
 * rejects zero and negatives.
 */
const app = buildApp();

beforeEach(async () => {
  await resetDatabase();
  setMarketStatusOverride('closed');
});

afterAll(async () => {
  setMarketStatusOverride(null);
  // pool is shared for the whole run; never closed by a single file
});

async function newUser() {
  const registration = await registerUser(app, { email: uniqueEmail('zero') });
  return { user: registration.user, token: registration.accessToken };
}

describe('housekeeping H1: exact-zero wallet operations succeed', () => {
  it('debits the full available balance and leaves exactly 0.0000', async () => {
    const { user } = await newUser();

    const result = await withTransaction((client) =>
      walletService.debit(
        client,
        { userId: user.id },
        { amount: '1000000.0000', description: 'Spend the whole balance' },
      ),
    );

    expect(result.entry.availableAfter).toBe('0.0000');
    const wallet = await walletFor(user.id);
    expect(wallet.available_balance).toBe('0.0000');
    expect(wallet.reserved_balance).toBe('0.0000');
  });

  it('reserves the full balance and leaves available exactly 0.0000', async () => {
    const { user } = await newUser();

    const result = await withTransaction((client) =>
      walletService.reserve(
        client,
        { userId: user.id },
        { amount: '1000000.0000', description: 'Reserve everything' },
      ),
    );

    expect(result.entry.availableAfter).toBe('0.0000');
    const wallet = await walletFor(user.id);
    expect(wallet.available_balance).toBe('0.0000');
    expect(wallet.reserved_balance).toBe('1000000.0000');
  });

  it('releases and settles reserved funds down to exactly 0.0000', async () => {
    const { user } = await newUser();

    await withTransaction((client) =>
      walletService.reserve(
        client,
        { userId: user.id },
        { amount: '1000000.0000', description: 'Reserve everything' },
      ),
    );

    const released = await withTransaction((client) =>
      walletService.release(
        client,
        { userId: user.id },
        { amount: '400000.0000', description: 'Partial release' },
      ),
    );
    expect(released.entry.reservedAfter).toBe('600000.0000');

    const settled = await withTransaction((client) =>
      walletService.settle(
        client,
        { userId: user.id },
        {
          reservedAmount: '600000.0000',
          availableDelta: '0',
          entryType: 'BUY_SETTLEMENT',
          description: 'Settle the rest',
        },
      ),
    );
    expect(settled.entry.reservedAfter).toBe('0.0000');

    const wallet = await walletFor(user.id);
    expect(wallet.reserved_balance).toBe('0.0000');
    expect(wallet.available_balance).toBe('400000.0000');
  });

  it('still rejects a zero-amount operation', async () => {
    const { user } = await newUser();

    await expect(
      withTransaction((client) =>
        walletService.debit(
          client,
          { userId: user.id },
          { amount: '0.0000', description: 'Nothing' },
        ),
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });

    await expect(
      withTransaction((client) =>
        walletService.settle(
          client,
          { userId: user.id },
          {
            reservedAmount: '0',
            availableDelta: '0',
            description: 'No movement',
          },
        ),
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
  });
});

describe('housekeeping H1: exact-zero at the trading level', () => {
  it('a BUY that consumes the whole balance leaves available 0.0000', async () => {
    const instrument = await seedInstrument({ price: '100.0000' });
    const { user, token } = await newUser();

    const body = {
      instrumentId: instrument.id,
      side: 'BUY',
      orderType: 'LIMIT',
      limitPrice: '100.0000',
      quantity: 10,
      clientOrderId: newClientOrderId('zero-buy'),
    };

    const estimate = await preview(app, token, body);
    expect(estimate.status).toBe(200);
    const requiredFunds = estimate.body.data.requiredFunds;

    // Leave exactly the required funds in the wallet.
    const wallet = await walletFor(user.id);
    const drain = new Decimal(wallet.available_balance).minus(requiredFunds);
    await withTransaction((client) =>
      walletService.debit(
        client,
        { userId: user.id },
        { amount: drain.toFixed(4), description: 'Drain to the exact order cost' },
      ),
    );
    expect((await walletFor(user.id)).available_balance).toBe(
      new Decimal(requiredFunds).toFixed(4),
    );

    const placed = await place(app, token, body);
    expect(placed.status).toBe(201);
    expect(placed.body.data.order.status).not.toBe('REJECTED');

    const after = await walletFor(user.id);
    expect(after.available_balance).toBe('0.0000');
  });
});
