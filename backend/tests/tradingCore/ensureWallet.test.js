import request from 'supertest';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setMarketStatusOverride } from '../../src/modules/trading-core/services/marketData/marketClock.service.js';
import { reconcileTrading } from '../../src/modules/trading-core/services/trading/tradingReconciliation.service.js';
import { reconcileWallets } from '../../src/modules/trading-core/services/walletReconciliation.service.js';
import { buildApp } from './helpers/app.js';
import {
  cookieFrom,
  createAdmin,
  createBareHostUser,
  DEFAULT_PASSWORD,
  trackUser,
  uniqueEmail,
  uniqueUsername,
} from './helpers/auth.js';
import { pool, resetDatabase } from './helpers/db.js';
import { entriesFor, newClientOrderId, seedInstrument, walletFor } from './helpers/trading.js';

const app = buildApp();

beforeEach(async () => {
  await resetDatabase();
  setMarketStatusOverride('open');
});

afterEach(() => {
  setMarketStatusOverride(null);
});

afterAll(async () => {
  // Shared pool closed by Vitest teardown.
});

/** Registers an account directly via OLD's endpoint without pre-warming GET /api/wallet. */
async function registerBrandNewUser() {
  await pool.query('DELETE FROM public."AuthRateLimit"');
  const payload = {
    fullName: 'Brand New User',
    email: uniqueEmail('ensure-wallet'),
    password: DEFAULT_PASSWORD,
    username: uniqueUsername('ew'),
  };
  const response = await request(app).post('/api/auth/register').send(payload);
  expect(response.status).toBe(201);
  const token = cookieFrom(response);
  const csrfToken = response.body.data.csrfToken;
  const user = response.body.data.user;
  trackUser(user.id);
  return {
    user,
    headers: { Cookie: `tw_session=${token}`, 'X-CSRF-Token': csrfToken },
  };
}

describe('ensureWallet guard', () => {
  it('auto-creates a wallet on GET /api/wallet for a brand-new user with exactly one INITIAL_CREDIT', async () => {
    const { user, headers } = await registerBrandNewUser();
    expect(await walletFor(user.id)).toBeUndefined();

    const res = await request(app).get('/api/wallet').set(headers);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      currency: 'INR',
      availableBalance: '1000000.0000',
      reservedBalance: '0.0000',
      totalBalance: '1000000.0000',
    });

    const entries = await entriesFor(user.id);
    expect(entries).toHaveLength(1);
    expect(entries[0].entry_type).toBe('INITIAL_CREDIT');
  });

  it('allows previewing and placing an order as the very first trading request without calling /api/wallet', async () => {
    const { user, headers } = await registerBrandNewUser();
    const instrument = await seedInstrument({ symbol: 'EWBUY', price: '500.0000' });
    expect(await walletFor(user.id)).toBeUndefined();

    const preview = await request(app)
      .post('/api/orders/preview')
      .set(headers)
      .send({ instrumentId: instrument.id, side: 'BUY', orderType: 'MARKET', quantity: 1 });
    expect(preview.status).toBe(200);
    expect(preview.body.data.availableFunds).toBe('1000000.0000');

    const walletAfterPreview = await walletFor(user.id);
    expect(walletAfterPreview).not.toBeNull();
    expect(walletAfterPreview.available_balance).toBe('1000000.0000');

    // Second brand-new user goes straight to POST /api/orders as first ever call.
    const second = await registerBrandNewUser();
    expect(await walletFor(second.user.id)).toBeUndefined();

    const placed = await request(app)
      .post('/api/orders')
      .set(second.headers)
      .send({
        instrumentId: instrument.id,
        side: 'BUY',
        orderType: 'MARKET',
        quantity: 1,
        clientOrderId: newClientOrderId(),
      });
    expect(placed.status).toBe(201);
    expect(placed.body.data.order.status).toBe('EXECUTED');
    expect(placed.body.data.trade.netAmount).toBe('506.9900');

    const entries = await entriesFor(second.user.id);
    expect(entries.map((entry) => entry.entry_type)).toEqual([
      'INITIAL_CREDIT',
      'ORDER_RESERVE',
      'BUY_SETTLEMENT',
    ]);

    const portfolio = await request(app).get('/api/portfolio/summary').set(second.headers);
    expect(portfolio.status).toBe(200);
    expect(portfolio.body.data.holdingsCount).toBe(1);
    expect(portfolio.body.data.wallet.availableBalance).toBe('999493.0100');

    expect((await reconcileWallets()).ok).toBe(true);
    expect((await reconcileTrading()).ok).toBe(true);
  });

  it('ensures wallet on portfolio, watchlist, and charges/estimate endpoints', async () => {
    const portfolioUser = await registerBrandNewUser();
    const portRes = await request(app).get('/api/portfolio/holdings').set(portfolioUser.headers);
    expect(portRes.status).toBe(200);
    expect((await walletFor(portfolioUser.user.id)).available_balance).toBe('1000000.0000');

    const watchlistUser = await registerBrandNewUser();
    const wlRes = await request(app).get('/api/watchlists').set(watchlistUser.headers);
    expect(wlRes.status).toBe(200);
    expect((await walletFor(watchlistUser.user.id)).available_balance).toBe('1000000.0000');

    const chargesUser = await registerBrandNewUser();
    const chargeInstrument = await seedInstrument({ symbol: 'EWCHG', price: '100.0000' });
    const chRes = await request(app)
      .post('/api/charges/estimate')
      .set(chargesUser.headers)
      .send({ instrumentId: chargeInstrument.id, side: 'BUY', quantity: 10, price: '100.0000' });
    expect(chRes.status).toBe(200);
    expect((await walletFor(chargesUser.user.id)).available_balance).toBe('1000000.0000');
  });

  it('produces exactly one wallet and one INITIAL_CREDIT under 10 parallel first requests', async () => {
    const { user, headers } = await registerBrandNewUser();
    expect(await walletFor(user.id)).toBeUndefined();

    const results = await Promise.all(
      Array.from({ length: 10 }, (_, idx) =>
        idx % 2 === 0
          ? request(app).get('/api/wallet').set(headers)
          : request(app).get('/api/portfolio/summary').set(headers),
      ),
    );

    for (const res of results) {
      expect(res.status).toBe(200);
    }

    const { rows: walletRows } = await pool.query('SELECT id FROM wallets WHERE user_id = $1', [
      user.id,
    ]);
    expect(walletRows).toHaveLength(1);
    const entries = await entriesFor(user.id);
    expect(entries).toHaveLength(1);
    expect(entries[0].entry_type).toBe('INITIAL_CREDIT');
    expect((await reconcileWallets()).ok).toBe(true);
  });

  it('allows admin adjust for an existing user without a wallet', async () => {
    const bare = await createBareHostUser('bare-adjust');
    const admin = await createAdmin(app);
    expect(await walletFor(bare.id)).toBeUndefined();

    const adjustRes = await request(app)
      .post(`/api/admin/users/${bare.id}/wallet/adjust`)
      .set({ Cookie: `tw_session=${admin.accessToken}`, 'X-CSRF-Token': admin.csrfToken })
      .send({ direction: 'credit', amount: '500.0000', reason: 'Welcome bonus' });

    expect(adjustRes.status).toBe(200);
    expect(adjustRes.body.data.wallet.availableBalance).toBe('1000500.0000');
    const entries = await entriesFor(bare.id);
    expect(entries.map((e) => e.entry_type)).toEqual(['INITIAL_CREDIT', 'ADMIN_CREDIT']);
    expect((await reconcileWallets()).ok).toBe(true);
  });

  it('rejects a deactivated user before wallet creation', async () => {
    const { user, headers } = await registerBrandNewUser();
    await pool.query('UPDATE public."User" SET "isActive" = false WHERE id = $1', [user.id]);

    const res = await request(app).get('/api/wallet').set(headers);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHENTICATED');
    expect(await walletFor(user.id)).toBeUndefined();
  });
});
