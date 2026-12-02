import { pool } from '../db/pool.js';

/**
 * Append-only admin audit trail. Rows are only ever inserted; the database
 * rejects UPDATE/DELETE/TRUNCATE (see the migration).
 */
export async function create(
  { actorId = null, action, targetType, targetId = null, details = {} },
  client = pool,
) {
  const { rows } = await client.query(
    `INSERT INTO admin_audit_log (actor_id, action, target_type, target_id, details)
     VALUES ($1, $2, $3, $4, $5::jsonb)
     RETURNING id, actor_id, action, target_type, target_id, details, created_at`,
    [actorId, action, targetType, targetId, JSON.stringify(details)],
  );
  return rows[0];
}

function buildFilters({ actorId, action, targetType, targetId, from, to, q }) {
  const values = [];
  const clauses = [];

  if (actorId) {
    values.push(actorId);
    clauses.push(`a.actor_id = $${values.length}`);
  }
  if (action) {
    values.push(action);
    clauses.push(`a.action = $${values.length}`);
  }
  if (targetType) {
    values.push(targetType);
    clauses.push(`a.target_type = $${values.length}`);
  }
  if (targetId) {
    values.push(targetId);
    clauses.push(`a.target_id = $${values.length}`);
  }
  if (from) {
    values.push(from);
    clauses.push(`a.created_at >= $${values.length}::date`);
  }
  if (to) {
    values.push(to);
    clauses.push(`a.created_at < ($${values.length}::date + INTERVAL '1 day')`);
  }
  if (q) {
    values.push(`%${q.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_')}%`);
    clauses.push(
      `(a.action ILIKE $${values.length} OR a.target_type ILIKE $${values.length}
        OR u.email ILIKE $${values.length} OR u.full_name ILIKE $${values.length})`,
    );
  }

  return { where: clauses.length ? `WHERE ${clauses.join(' AND ')}` : '', values };
}

const LIST_COLUMNS = `a.id, a.created_at, a.action, a.target_type, a.target_id, a.details,
  u.id AS actor_id, u.full_name AS actor_full_name, u.email AS actor_email`;

export async function list(filters = {}, client = pool) {
  const { where, values } = buildFilters(filters);
  values.push(filters.limit ?? 25, filters.offset ?? 0);

  const { rows } = await client.query(
    `SELECT ${LIST_COLUMNS}
       FROM admin_audit_log a
       LEFT JOIN trading.user_directory u ON u.id = a.actor_id
      ${where}
      ORDER BY a.created_at DESC, a.id DESC
      LIMIT $${values.length - 1} OFFSET $${values.length}`,
    values,
  );
  return rows;
}

export async function listAll(filters = {}, limit = 10_000, client = pool) {
  const { where, values } = buildFilters(filters);
  values.push(limit);
  const { rows } = await client.query(
    `SELECT ${LIST_COLUMNS}
       FROM admin_audit_log a
       LEFT JOIN trading.user_directory u ON u.id = a.actor_id
      ${where}
      ORDER BY a.created_at DESC, a.id DESC
      LIMIT $${values.length}`,
    values,
  );
  return rows;
}

export async function countFiltered(filters = {}, client = pool) {
  const { where, values } = buildFilters(filters);
  const { rows } = await client.query(
    `SELECT count(*)::int AS total
       FROM admin_audit_log a
       LEFT JOIN trading.user_directory u ON u.id = a.actor_id
      ${where}`,
    values,
  );
  return rows[0].total;
}

export async function distinctActions(client = pool) {
  const { rows } = await client.query(
    'SELECT DISTINCT action FROM admin_audit_log ORDER BY action ASC',
  );
  return rows.map((row) => row.action);
}

export async function count({ action } = {}, client = pool) {
  const { rows } = action
    ? await client.query('SELECT COUNT(*)::int AS count FROM admin_audit_log WHERE action = $1', [
        action,
      ])
    : await client.query('SELECT COUNT(*)::int AS count FROM admin_audit_log');
  return rows[0].count;
}
