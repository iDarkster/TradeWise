import { pool } from '../db/pool.js';

const SCHEDULE_COLUMNS = `s.id, s.segment, s.version, s.name, s.notes, s.status,
  s.effective_from, s.effective_to, s.created_by, s.activated_by, s.created_at, s.updated_at`;

const RULE_COLUMNS = `id, schedule_id, component_code, label, side, calc_type, rate,
  flat_amount, min_amount, max_amount, rounding, is_gst_base, display_order, created_at, updated_at`;

export async function findActive(segment, db = pool) {
  const { rows } = await db.query(
    `SELECT ${SCHEDULE_COLUMNS} FROM charge_schedules s
      WHERE s.segment = $1 AND s.status = 'active'
      LIMIT 1`,
    [segment],
  );
  return rows[0] ?? null;
}

export async function findActiveForUpdate(segment, db = pool) {
  const { rows } = await db.query(
    `SELECT ${SCHEDULE_COLUMNS} FROM charge_schedules s
      WHERE s.segment = $1 AND s.status = 'active'
      FOR UPDATE`,
    [segment],
  );
  return rows[0] ?? null;
}

export async function findById(id, db = pool) {
  const { rows } = await db.query(
    `SELECT ${SCHEDULE_COLUMNS} FROM charge_schedules s WHERE s.id = $1`,
    [id],
  );
  return rows[0] ?? null;
}

export async function findByIdForUpdate(id, db = pool) {
  const { rows } = await db.query(
    `SELECT ${SCHEDULE_COLUMNS} FROM charge_schedules s WHERE s.id = $1 FOR UPDATE`,
    [id],
  );
  return rows[0] ?? null;
}

export async function findBySegment(segment, db = pool) {
  const { rows } = await db.query(
    `SELECT ${SCHEDULE_COLUMNS} FROM charge_schedules s
      WHERE s.segment = $1
      ORDER BY s.version DESC
      LIMIT 1`,
    [segment],
  );
  return rows[0] ?? null;
}

export async function listRules(scheduleId, db = pool) {
  const { rows } = await db.query(
    `SELECT ${RULE_COLUMNS} FROM charge_rules
      WHERE schedule_id = $1
      ORDER BY display_order ASC, id ASC`,
    [scheduleId],
  );
  return rows;
}

export async function listSchedules({ status }, db = pool) {
  const { rows } = await db.query(
    `SELECT ${SCHEDULE_COLUMNS},
            u.email AS created_by_email,
            (SELECT count(*)::int FROM charge_rules r WHERE r.schedule_id = s.id) AS rule_count
       FROM charge_schedules s
       LEFT JOIN trading.user_directory u ON u.id = s.created_by
      WHERE ($1::charge_schedule_status IS NULL OR s.status = $1)
      ORDER BY s.version DESC`,
    [status ?? null],
  );
  return rows;
}

export async function nextVersion(segment, db = pool) {
  const { rows } = await db.query(
    `SELECT COALESCE(MAX(version), 0) + 1 AS version FROM charge_schedules WHERE segment = $1`,
    [segment],
  );
  return rows[0].version;
}

export async function insert(
  { segment, version, name, notes = null, createdBy = null },
  db = pool,
) {
  const { rows } = await db.query(
    `INSERT INTO charge_schedules (segment, version, name, notes, status, created_by)
     VALUES ($1, $2, $3, $4, 'draft', $5)
     RETURNING id, segment, version, name, notes, status, effective_from, effective_to,
               created_by, activated_by, created_at, updated_at`,
    [segment, version, name, notes, createdBy],
  );
  return rows[0];
}

export async function updateMeta(id, { name, notes }, db = pool) {
  const { rows } = await db.query(
    `UPDATE charge_schedules
        SET name = COALESCE($2, name),
            notes = CASE WHEN $3::boolean THEN $4 ELSE notes END
      WHERE id = $1
      RETURNING id, segment, version, name, notes, status, effective_from, effective_to,
                created_by, activated_by, created_at, updated_at`,
    [id, name ?? null, notes !== undefined, notes ?? null],
  );
  return rows[0] ?? null;
}

export async function insertRules(scheduleId, rules, db = pool) {
  const rows = [];
  for (const rule of rules) {
    const { rows: inserted } = await db.query(
      `INSERT INTO charge_rules
         (schedule_id, component_code, label, side, calc_type, rate, flat_amount,
          min_amount, max_amount, rounding, is_gst_base, display_order)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       RETURNING ${RULE_COLUMNS}`,
      [
        scheduleId,
        rule.componentCode,
        rule.label,
        rule.side,
        rule.calcType,
        rule.rate ?? null,
        rule.flatAmount ?? null,
        rule.minAmount ?? null,
        rule.maxAmount ?? null,
        rule.rounding ?? 'PAISE',
        rule.isGstBase ?? false,
        rule.displayOrder,
      ],
    );
    rows.push(inserted[0]);
  }
  return rows;
}

export async function deleteRules(scheduleId, db = pool) {
  await db.query('DELETE FROM charge_rules WHERE schedule_id = $1', [scheduleId]);
}

export async function retireActive(segment, now, db = pool) {
  const { rows } = await db.query(
    `UPDATE charge_schedules
        SET status = 'retired', effective_to = $2
      WHERE segment = $1 AND status = 'active'
      RETURNING id, segment, version, name, notes, status, effective_from, effective_to,
                created_by, activated_by, created_at, updated_at`,
    [segment, now],
  );
  return rows[0] ?? null;
}

export async function activateDraft(id, { now, adminId = null }, db = pool) {
  const { rows } = await db.query(
    `UPDATE charge_schedules
        SET status = 'active', effective_from = $2, activated_by = $3
      WHERE id = $1 AND status = 'draft'
      RETURNING id, segment, version, name, notes, status, effective_from, effective_to,
                created_by, activated_by, created_at, updated_at`,
    [id, now, adminId],
  );
  return rows[0] ?? null;
}

export async function remove(id, db = pool) {
  const { rowCount } = await db.query('DELETE FROM charge_schedules WHERE id = $1', [id]);
  return rowCount > 0;
}

/** Serialises version assignment per segment for the life of a transaction. */
export async function lockVersionSequence(client) {
  await client.query("SELECT pg_advisory_xact_lock(hashtext('tradewise_charge_schedule_version'))");
}

/** Serialises activations across the whole segment for the life of a transaction. */
export async function lockActivation(client) {
  await client.query(
    "SELECT pg_advisory_xact_lock(hashtext('tradewise_charge_schedule_activation'))",
  );
}
