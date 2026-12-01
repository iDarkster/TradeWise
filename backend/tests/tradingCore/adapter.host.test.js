import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from './helpers/app.js';
import { authHeaders, registerUser, uniqueEmail } from './helpers/auth.js';
import { pool, resetDatabase } from './helpers/db.js';

/**
 * Host-adapter contract.
 *
 * The module was written against its own identity model (`users` table, Bearer
 * tokens, `AUTHENTICATION_REQUIRED`). Mounted on the host it must instead use
 * the host's session, the host's role enum and the host's error envelope — and
 * it must not write host identity at all. These tests pin exactly that boundary.
 */
const app = buildApp();
const MODULE_ROOT = fileURLToPath(new URL('../../src/modules/trading-core', import.meta.url));

beforeAll(async () => {
  await resetDatabase();
}, 60_000);

afterAll(async () => {
  // The pool is shared for the whole run and is not closed here.
});

describe('identity projection', () => {
  it('maps a host account into trading.user_directory', async () => {
    const { user } = await registerUser(app, { fullName: 'Asha Rao' });

    const { rows } = await pool.query(
      'SELECT role, full_name, status, email FROM trading.user_directory WHERE id = $1',
      [user.id],
    );

    expect(rows[0]).toMatchObject({
      role: 'user',
      full_name: 'Asha Rao',
      status: 'active',
    });
    expect(rows[0].email).toBe(user.email);
  });

  it('reports the lowered host role for an admin', async () => {
    const { user } = await registerUser(app);
    await pool.query('UPDATE public."User" SET role = $2 WHERE id = $1', [user.id, 'ADMIN']);

    const { rows } = await pool.query(
      'SELECT role FROM trading.user_directory WHERE id = $1',
      [user.id],
    );
    expect(rows[0].role).toBe('admin');
  });

  it('reports a suspended and a soft-deleted account as deactivated', async () => {
    const suspended = await registerUser(app);
    const deleted = await registerUser(app);

    await pool.query('UPDATE public."User" SET "isActive" = false WHERE id = $1', [suspended.user.id]);
    await pool.query('UPDATE public."User" SET "deletedAt" = now() WHERE id = $1', [deleted.user.id]);

    const { rows } = await pool.query(
      'SELECT id, status FROM trading.user_directory WHERE id = ANY($1::uuid[])',
      [[suspended.user.id, deleted.user.id]],
    );

    expect(rows.map((row) => row.status)).toEqual(['deactivated', 'deactivated']);
  });

  it('falls back to the email when the account has no profile name', async () => {
    const email = uniqueEmail('no-profile');
    const inserted = await pool.query(
      `INSERT INTO public."User" (id, email, "passwordHash", role, "isActive", "createdAt", "updatedAt")
       VALUES (gen_random_uuid(), $1, 'x', 'USER', true, now(), now()) RETURNING id`,
      [email],
    );

    const { rows } = await pool.query(
      'SELECT full_name FROM trading.user_directory WHERE id = $1',
      [inserted.rows[0].id],
    );
    expect(rows[0].full_name).toBe(email);
  });
});

describe('host session semantics', () => {
  it('stops accepting a session once the host deactivates the account', async () => {
    const { user, accessToken } = await registerUser(app);

    const before = await request(app).get('/api/wallet').set(authHeaders(accessToken));
    expect(before.status).toBe(200);

    await pool.query('UPDATE public."User" SET "isActive" = false WHERE id = $1', [user.id]);

    const after = await request(app).get('/api/wallet').set(authHeaders(accessToken));
    expect(after.status).toBe(401);
    expect(after.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('requires the host CSRF token on mutations', async () => {
    const { accessToken } = await registerUser(app);

    const response = await request(app)
      .post('/api/watchlists')
      .set({ Cookie: `tw_session=${accessToken}` })
      .send({ name: 'No CSRF' });

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('CSRF_TOKEN_INVALID');
  });

  it('uses the host error envelope for validation failures', async () => {
    const { accessToken } = await registerUser(app);

    const response = await request(app)
      .get('/api/market/quotes?ids=not-a-uuid')
      .set(authHeaders(accessToken));

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    // The host's envelope names each offending field; array items are indexed.
    const fields = Object.keys(response.body.error.details.fields);
    expect(fields.some((field) => field === 'ids' || field.startsWith('ids.'))).toBe(true);
  });

  it('accepts a repeated query parameter (Express 5 freezes req.query)', async () => {
    const { accessToken } = await registerUser(app);
    const id = '00000000-0000-4000-8000-000000000001';

    const response = await request(app)
      .get(`/api/market/quotes?ids=${id}&ids=${id}`)
      .set(authHeaders(accessToken));

    // The service answers 400 or 200 depending on instrument existence; what
    // matters is that rewriting req.query does not throw a 500.
    expect(response.status).toBeLessThan(500);
  });
});

describe('module source boundaries', () => {
  function moduleFiles(dir, out = []) {
    for (const entry of readdirSync(dir)) {
      const path = join(dir, entry);
      if (statSync(path).isDirectory()) moduleFiles(path, out);
      else if (path.endsWith('.js') || path.endsWith('.ts')) out.push(path);
    }
    return out;
  }

  /** Comments may name host tables; only executable SQL is checked. */
  function withoutComments(source) {
    return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
  }

  it('never reads or writes the host identity tables directly', () => {
    const offenders = [];
    for (const file of moduleFiles(MODULE_ROOT)) {
      const rel = relative(MODULE_ROOT, file).split('\\').join('/');
      const source = withoutComments(readFileSync(file, 'utf8'));
      if (
        /public\s*\.\s*"User"/i.test(source) ||
        /\b(?:FROM|JOIN|INTO|UPDATE)\s+(?:public\.)?"?users"?\b/i.test(source)
      ) {
        offenders.push(rel);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('reads identity through the user_directory view', () => {
    const repositories = join(MODULE_ROOT, 'repositories');
    const readers = readdirSync(repositories)
      .filter((name) => name.endsWith('.js'))
      .filter((name) => readFileSync(join(repositories, name), 'utf8').includes('trading.user_directory'));

    expect(readers.length).toBeGreaterThan(0);
  });

  it('takes the caller identity from the host chain, not from the request', () => {
    const source = readFileSync(join(MODULE_ROOT, 'middleware/authenticate.js'), 'utf8');
    expect(source).toContain('getContext');
    expect(source).toContain('req.user');
  });
});
