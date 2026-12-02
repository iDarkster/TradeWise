import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { pool } from './db.js';

/**
 * Real host authentication for the ported suites.
 *
 * The source project signed in with a Bearer access token. OLD uses an opaque,
 * database-backed session cookie plus a session-bound CSRF token, so these
 * helpers obtain a REAL session through OLD's real endpoints and turn it into
 * exactly the header shape the ported tests already use:
 *
 *   const { accessToken } = await registerUser(app);
 *   await request(app).get('/api/wallet').set(authHeaders(accessToken));
 *   // -> Cookie: tw_session=<token>;  X-CSRF-Token: <derived token>
 *
 * The CSRF token returned by login/register is cached per session; any other
 * token (e.g. a deliberately corrupted one used by a negative test) falls back
 * to re-deriving it, which is exactly what the host does internally.
 */

export const SESSION_COOKIE = 'tw_session';

/** Satisfies the host password policy (>=8, digit, special, no whitespace). */
export const DEFAULT_PASSWORD = 'Password1!';

const ADMIN_PASSWORD = 'AdminPass1!';

/** session token -> csrf token, filled by register/login. */
const csrfByToken = new Map();

/** Accounts created through this module, removed by `pruneTrackedUsers`. */
const trackedUserIds = new Set();

export function uniqueEmail(prefix = 'student') {
  return `${prefix}-${randomUUID()}@tradewise.test`;
}

export function uniqueUsername(prefix = 'u') {
  return `${prefix}_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
}

/** Reads a cookie value from a supertest response. */
export function cookieFrom(response, name = SESSION_COOKIE) {
  const raw = response.headers['set-cookie'] ?? [];
  const list = Array.isArray(raw) ? raw : [raw];
  const match = list.find((cookie) => cookie.startsWith(`${name}=`));
  if (!match) return null;
  return match.split(';')[0].slice(name.length + 1);
}

export function cookieHeader(token, name = SESSION_COOKIE) {
  return `${name}=${token}`;
}

/**
 * Clears the host's PostgreSQL-backed auth rate-limit buckets.
 *
 * The ported suites create and sign in many accounts within one file; the host
 * deliberately limits login/registration attempts per IP and per email, so the
 * buckets are dropped before each sign-in. Only the host's own table is touched.
 */
async function clearAuthRateLimits() {
  await pool.query('DELETE FROM public."AuthRateLimit"');
}

/** Marks an account for removal when the suite resets the database. */
export function trackUser(id) {
  if (id) trackedUserIds.add(id);
  return id;
}

/** Deletes accounts this process created; trading rows are already truncated. */
export async function pruneTrackedUsers() {
  const ids = [...trackedUserIds];
  trackedUserIds.clear();
  if (ids.length === 0) return;

  await pool.query('ALTER TABLE public."SecurityAuditLog" DISABLE TRIGGER USER');
  try {
    await pool.query('DELETE FROM public."SecurityAuditLog" WHERE "userId" = ANY($1::uuid[])', [ids]);
  } finally {
    await pool.query('ALTER TABLE public."SecurityAuditLog" ENABLE TRIGGER USER');
  }

  await pool.query('DELETE FROM public."AuthSession" WHERE "userId" = ANY($1::uuid[])', [ids]);
  await pool.query('DELETE FROM public."Profile" WHERE "userId" = ANY($1::uuid[])', [ids]);
  await pool.query('DELETE FROM public."User" WHERE id = ANY($1::uuid[])', [ids]);
}

/**
 * Creates a host account with no trading wallet — the state a pre-existing
 * account is in before the wallet backfill runs. No session is created.
 */
export async function createBareHostUser(prefix = 'legacy') {
  const email = uniqueEmail(prefix);
  const { rows } = await pool.query(
    `INSERT INTO public."User" (id, email, "passwordHash", role, "isActive", "createdAt", "updatedAt")
     VALUES (gen_random_uuid(), $1, 'not-a-real-hash', 'USER', true, now(), now())
     RETURNING id, email`,
    [email],
  );
  trackUser(rows[0].id);
  return rows[0];
}

/**
 * Gives a just-registered account its wallet through the module's own lazy
 * creation path (GET /api/wallet), which is what a real client does on first
 * load. The source project created the wallet inside registration; the host
 * keeps its registration untouched, so the ported suites materialise it here.
 */
async function materialiseWallet(app, token) {
  if (!token) return;
  await request(app).get('/api/wallet').set(authHeaders(token));
}

/**
 * Registers a learner through OLD's real endpoint.
 *
 * @returns {{ response: import('supertest').Response, payload: object,
 *             user: any, accessToken: string|null, token: string|null,
 *             csrfToken: string|undefined }}
 */
export async function registerUser(app, overrides = {}) {
  const payload = {
    fullName: 'Test Student',
    email: uniqueEmail(),
    password: DEFAULT_PASSWORD,
    username: uniqueUsername(),
    ...overrides,
  };

  await clearAuthRateLimits();
  const response = await request(app).post('/api/auth/register').send(payload);

  const token = cookieFrom(response);
  const csrfToken = response.body?.data?.csrfToken;
  if (token && csrfToken) csrfByToken.set(token, csrfToken);
  trackUser(response.body?.data?.user?.id);

  if (response.status === 201) await materialiseWallet(app, token);

  return {
    response,
    payload,
    user: response.body?.data?.user,
    accessToken: token,
    token,
    csrfToken,
  };
}

/** Signs in through OLD's real endpoint (email or username identifier). */
export async function loginUser(app, { email, password, identifier } = {}) {
  const body = { identifier: identifier ?? email, password };

  await clearAuthRateLimits();
  const response = await request(app).post('/api/auth/login').send(body);

  const token = cookieFrom(response);
  const csrfToken = response.body?.data?.csrfToken;
  if (token && csrfToken) csrfByToken.set(token, csrfToken);

  return {
    response,
    user: response.body?.data?.user,
    accessToken: token,
    token,
    csrfToken,
  };
}

/**
 * Creates an ADMIN directly in the host's identity tables (the host's admin
 * bootstrap is interactive), then signs in for real.
 */
export async function createAdmin(app, password = ADMIN_PASSWORD) {
  const { hashPassword } = await import('../../../src/utils/crypto.js');

  const email = uniqueEmail('admin');
  const username = uniqueUsername('admin');
  const passwordHash = await hashPassword(password);

  const { rows } = await pool.query(
    `INSERT INTO public."User" (id, email, "passwordHash", role, "isActive", "createdAt", "updatedAt")
     VALUES (gen_random_uuid(), $1, $2, 'ADMIN', true, now(), now())
     RETURNING id, email`,
    [email, passwordHash],
  );
  const admin = rows[0];

  await pool.query(
    `INSERT INTO public."Profile" (id, "userId", username, "fullName")
     VALUES (gen_random_uuid(), $1, $2, $3)`,
    [admin.id, username, 'Test Admin'],
  );

  trackUser(admin.id);
  const login = await loginUser(app, { email, password });

  return {
    id: admin.id,
    email,
    username,
    password,
    accessToken: login.accessToken,
    token: login.accessToken,
    csrfToken: login.csrfToken,
  };
}

/**
 * Header bundle for one session: the host's session cookie plus the CSRF token
 * every unsafe method requires. Safe methods ignore the CSRF header.
 *
 * Every token handed out by `registerUser` / `loginUser` / `createAdmin` is in
 * the cache, so this stays synchronous and drops into `.set(authHeaders(token))`
 * at the ported call sites. A token we did not issue (only used by negative
 * authentication tests) gets no CSRF header, which is correct: those requests
 * are rejected as unauthenticated before CSRF is considered.
 */
export function authHeaders(token) {
  if (!token) return {};
  const csrf = csrfByToken.get(token);
  return csrf
    ? { Cookie: cookieHeader(token), 'X-CSRF-Token': csrf }
    : { Cookie: cookieHeader(token) };
}

/** Alias kept for call sites written against the earlier name. */
export const sessionHeaders = authHeaders;
