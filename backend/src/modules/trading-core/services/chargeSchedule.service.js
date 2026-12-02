import {
  ACTIVE_SCHEDULE_CACHE_TTL_MS,
  DEFAULT_CHARGE_SCHEDULE,
  DEFAULT_CHARGE_SEGMENT,
} from '../config/charges.js';
import { logger } from '../config/logger.js';
import { pool, withTransaction } from '../db/pool.js';
import { calculateCharges } from '../domain/charges/calculator.js';
import { validateRuleSet } from '../domain/charges/ruleValidation.js';
import * as auditLog from '../repositories/adminAuditLog.repository.js';
import * as schedules from '../repositories/chargeSchedule.repository.js';
import { AppError } from '../utils/AppError.js';
import { toDecimal, toMoneyString } from '../utils/money.js';

/**
 * Charge schedules, their lifecycle and the calculator entry point.
 *
 * INTERNAL CONTRACT — used by the future trading engine:
 *
 *   const breakdown = await chargeSchedule.computeCharges(client, {
 *     side: 'BUY', quantity: 100, price: '1000.0000',
 *   });
 *
 * It accepts the caller's pg client, never opens its own transaction, and
 * reads through that client (bypassing the read cache). A trade MUST persist
 * `scheduleId` plus the returned breakdown snapshot, because activating a new
 * schedule changes what future estimates return but never rewrites history.
 */

const cache = new Map();

function isClient(value) {
  return Boolean(value) && typeof value.query === 'function';
}

function splitClient(first, second, fallback) {
  if (isClient(first) || first === null || first === undefined) {
    return { client: first ?? pool, rest: second ?? fallback };
  }
  return { client: pool, rest: first ?? fallback };
}

function unavailable() {
  return new AppError(
    'Charges are temporarily unavailable because no active charge schedule is configured.',
    { statusCode: 503, code: 'CHARGE_SCHEDULE_UNAVAILABLE' },
  );
}

function scheduleNotFound() {
  return AppError.notFound('Charge schedule not found', undefined, 'CHARGE_SCHEDULE_NOT_FOUND');
}

export function toRuleView(row) {
  return {
    id: row.id,
    code: row.component_code,
    label: row.label,
    side: row.side,
    calcType: row.calc_type,
    rate: row.rate === null || row.rate === undefined ? null : toDecimal(row.rate).toFixed(8),
    flatAmount: row.flat_amount === null ? null : toMoneyString(row.flat_amount),
    minAmount: row.min_amount === null ? null : toMoneyString(row.min_amount),
    maxAmount: row.max_amount === null ? null : toMoneyString(row.max_amount),
    rounding: row.rounding,
    isGstBase: row.is_gst_base,
    displayOrder: row.display_order,
  };
}

export function toScheduleView(schedule, ruleRows, extra = {}) {
  return {
    id: schedule.id,
    segment: schedule.segment,
    version: schedule.version,
    name: schedule.name,
    notes: schedule.notes,
    status: schedule.status,
    effectiveFrom: schedule.effective_from ?? null,
    effectiveTo: schedule.effective_to ?? null,
    rules: ruleRows.map(toRuleView),
    ...extra,
  };
}

/** Converts a stored rule (or a rule view) back into validation input. */
function ruleToInput(rule) {
  return {
    componentCode: rule.componentCode ?? rule.code,
    label: rule.label,
    side: rule.side,
    calcType: rule.calcType,
    rate: rule.rate ?? undefined,
    flatAmount: rule.flatAmount ?? undefined,
    minAmount: rule.minAmount ?? undefined,
    maxAmount: rule.maxAmount ?? undefined,
    rounding: rule.rounding,
    isGstBase: rule.isGstBase,
    displayOrder: rule.displayOrder,
  };
}

export function invalidateScheduleCache() {
  cache.clear();
}

/**
 * The active schedule plus its rules. A missing schedule is a 503, never a
 * silent zero-charge default.
 *
 * `getActiveSchedule(client, segment)` — the org is `(client?, segment)`.
 * The client-aware path always reads the database; only the pool path uses
 * the 30s cache.
 */
export async function getActiveSchedule(first, second) {
  const { client, rest } = splitClient(first, second, DEFAULT_CHARGE_SEGMENT);
  const segment = rest;

  if (client === pool) {
    const cached = cache.get(segment);
    if (cached && cached.expiresAt > Date.now()) {
      return structuredClone(cached.value);
    }
  }

  const schedule = await schedules.findActive(segment, client);
  if (!schedule) throw unavailable();

  const view = toScheduleView(schedule, await schedules.listRules(schedule.id, client));

  if (client === pool) {
    cache.set(segment, {
      value: structuredClone(view),
      expiresAt: Date.now() + ACTIVE_SCHEDULE_CACHE_TTL_MS,
    });
  }

  return view;
}

/** Any schedule by id (draft, active or retired) — used for historical replay. */
export async function getScheduleById(first, second) {
  const { client, rest } = splitClient(first, second, undefined);
  if (!rest) throw AppError.badRequest('scheduleId is required', undefined, 'VALIDATION_ERROR');

  const schedule = await schedules.findById(rest, client);
  if (!schedule) throw scheduleNotFound();

  return toScheduleView(schedule, await schedules.listRules(schedule.id, client));
}

/**
 * Runs the pure calculator against the active schedule (or an explicit one)
 * and attaches the schedule identity the caller must persist.
 */
export async function computeCharges(first, second) {
  const { client, rest } = splitClient(first, second, {});
  const input = rest ?? {};

  const schedule = input.scheduleId
    ? await getScheduleById(client, input.scheduleId)
    : await getActiveSchedule(client, input.segment ?? DEFAULT_CHARGE_SEGMENT);

  const breakdown = calculateCharges({
    rules: schedule.rules,
    side: input.side,
    quantity: input.quantity,
    price: input.price,
  });

  return {
    ...breakdown,
    schedule: {
      id: schedule.id,
      version: schedule.version,
      name: schedule.name,
      effectiveFrom: schedule.effectiveFrom,
    },
  };
}

export async function listSchedules({ status } = {}) {
  const rows = await schedules.listSchedules({ status });
  return rows.map((row) => ({
    id: row.id,
    segment: row.segment,
    version: row.version,
    name: row.name,
    notes: row.notes,
    status: row.status,
    effectiveFrom: row.effective_from,
    effectiveTo: row.effective_to,
    ruleCount: row.rule_count,
    createdBy: row.created_by ? { id: row.created_by, email: row.created_by_email } : null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));
}

function mapWriteError(error, message, code) {
  if (error.code === '23505') {
    return AppError.conflict(message, undefined, code);
  }
  if (error.code === '23514' || error.code === '23503' || error.name === 'ZodError') {
    return AppError.badRequest(
      error.message ?? 'The charge schedule could not be saved.',
      undefined,
      'VALIDATION_ERROR',
    );
  }
  return error;
}

async function loadView(id, client) {
  const schedule = await schedules.findById(id, client);
  if (!schedule) throw scheduleNotFound();
  return toScheduleView(schedule, await schedules.listRules(id, client));
}

async function writeAudit(client, { adminId, action, schedule, details }) {
  await auditLog.create(
    {
      actorId: adminId,
      action,
      targetType: 'charge_schedule',
      targetId: schedule.id,
      details: {
        version: schedule.version,
        name: schedule.name,
        ...details,
      },
    },
    client,
  );
}

/**
 * Creates a draft. The version number is assigned inside the transaction under
 * an advisory lock; when neither rules nor a source are supplied the active
 * schedule is cloned.
 */
export async function createDraft({
  adminId,
  name,
  notes = null,
  copyFromScheduleId = null,
  rules,
  segment = DEFAULT_CHARGE_SEGMENT,
}) {
  try {
    return await withTransaction(async (client) => {
      await schedules.lockVersionSequence(client);

      let input = rules;
      if (!input) {
        const source = copyFromScheduleId
          ? await schedules.findById(copyFromScheduleId, client)
          : await schedules.findActive(segment, client);
        if (!source) {
          throw AppError.conflict(
            'There is no active charge schedule to copy. Provide rules instead.',
            undefined,
            'NO_ACTIVE_CHARGE_SCHEDULE',
          );
        }
        const sourceRules = await schedules.listRules(source.id, client);
        input = sourceRules.map(toRuleView).map(ruleToInput);
      }

      const normalised = validateRuleSet(input);
      const version = await schedules.nextVersion(segment, client);
      const created = await schedules.insert(
        { segment, version, name, notes, createdBy: adminId },
        client,
      );
      await schedules.insertRules(created.id, normalised, client);

      const view = await loadView(created.id, client);
      await writeAudit(client, {
        adminId,
        action: 'charges.schedule.create',
        schedule: created,
        details: {
          status: 'draft',
          ruleCount: view.rules.length,
          copiedFromScheduleId: copyFromScheduleId ?? null,
        },
      });
      return view;
    });
  } catch (error) {
    throw mapWriteError(
      error,
      'A charge schedule with this version already exists.',
      'CHARGE_SCHEDULE_CONFLICT',
    );
  }
}

/** Replaces the name/notes and the full rule set of a draft. */
export async function updateDraft({ adminId, id, name, notes, rules }) {
  try {
    return await withTransaction(async (client) => {
      const schedule = await schedules.findByIdForUpdate(id, client);
      if (!schedule) throw scheduleNotFound();
      if (schedule.status !== 'draft') {
        throw AppError.conflict(
          'Only draft charge schedules can be edited.',
          { status: schedule.status },
          'SCHEDULE_NOT_EDITABLE',
        );
      }

      const normalised = validateRuleSet(rules);
      await schedules.updateMeta(id, { name, notes }, client);
      await schedules.deleteRules(id, client);
      await schedules.insertRules(id, normalised, client);

      const view = await loadView(id, client);
      await writeAudit(client, {
        adminId,
        action: 'charges.schedule.update',
        schedule: view,
        details: { ruleCount: view.rules.length },
      });
      return view;
    });
  } catch (error) {
    throw mapWriteError(
      error,
      'The charge schedule could not be saved.',
      'CHARGE_SCHEDULE_CONFLICT',
    );
  }
}

/** Deletes a draft (and its rules through ON DELETE CASCADE). */
export async function deleteDraft({ adminId, id }) {
  return withTransaction(async (client) => {
    const schedule = await schedules.findByIdForUpdate(id, client);
    if (!schedule) throw scheduleNotFound();
    if (schedule.status !== 'draft') {
      throw AppError.conflict(
        'Only draft charge schedules can be deleted.',
        { status: schedule.status },
        'SCHEDULE_NOT_EDITABLE',
      );
    }

    const ruleCount = (await schedules.listRules(id, client)).length;
    await schedules.remove(id, client);
    await writeAudit(client, {
      adminId,
      action: 'charges.schedule.delete',
      schedule,
      details: { ruleCount },
    });
    return { id, version: schedule.version, deleted: true };
  });
}

/**
 * Activates a draft in one transaction: retire the segment's active schedule,
 * validate and activate the draft. An advisory lock serialises activations so
 * the partial unique index is never raced.
 */
export async function activateSchedule({ adminId, id }) {
  const result = await withTransaction(async (client) => {
    const draft = await schedules.findByIdForUpdate(id, client);
    if (!draft) throw scheduleNotFound();
    if (draft.status !== 'draft') {
      throw AppError.conflict(
        'Only draft charge schedules can be activated.',
        { status: draft.status },
        'SCHEDULE_NOT_ACTIVATABLE',
      );
    }

    const ruleRows = await schedules.listRules(id, client);
    if (ruleRows.length === 0) {
      throw AppError.badRequest(
        'A charge schedule needs at least one rule before it can be activated.',
        undefined,
        'SCHEDULE_HAS_NO_RULES',
      );
    }
    validateRuleSet(ruleRows.map(toRuleView).map(ruleToInput));

    await schedules.lockActivation(client);
    const active = await schedules.findActiveForUpdate(draft.segment, client);
    const now = new Date();

    let retired = null;
    if (active && active.id !== draft.id) {
      retired = await schedules.retireActive(draft.segment, now, client);
    }

    const activated = await schedules.activateDraft(id, { now, adminId }, client);
    if (!activated) {
      throw AppError.conflict(
        'This charge schedule is no longer a draft.',
        undefined,
        'SCHEDULE_NOT_ACTIVATABLE',
      );
    }

    const view = await loadView(id, client);
    await writeAudit(client, {
      adminId,
      action: 'charges.schedule.activate',
      schedule: activated,
      details: {
        ruleCount: view.rules.length,
        retiredScheduleId: retired?.id ?? null,
        retiredVersion: retired?.version ?? null,
      },
    });

    // Clear inside the transaction and again after it commits, so a reader
    // cannot keep serving the pre-activation schedule.
    invalidateScheduleCache();
    return view;
  });

  invalidateScheduleCache();
  logger.info(
    { scheduleId: result.id, version: result.version, adminId },
    'Charge schedule activated',
  );
  return result;
}

/** Runs the calculator against any schedule so an admin can preview it. */
export async function previewSchedule({ scheduleId, side, quantity, price }) {
  return computeCharges({ scheduleId: scheduleId ?? undefined, side, quantity, price });
}

/**
 * Idempotent bootstrap: creates version 1 with the defaults and activates it,
 * but only when the segment has no schedule at all. Never overwrites an
 * admin's work (`npm run charges:seed`).
 */
export async function seedDefaultSchedule(client = null) {
  const run = async (db) => {
    const existing = await schedules.findBySegment(DEFAULT_CHARGE_SEGMENT, db);
    if (existing) {
      return {
        created: false,
        scheduleId: existing.id,
        version: existing.version,
        status: existing.status,
        rules: (await schedules.listRules(existing.id, db)).length,
      };
    }

    await schedules.lockVersionSequence(db);
    const normalised = validateRuleSet(DEFAULT_CHARGE_SCHEDULE.rules);
    const version = await schedules.nextVersion(DEFAULT_CHARGE_SEGMENT, db);
    const schedule = await schedules.insert(
      {
        segment: DEFAULT_CHARGE_SEGMENT,
        version,
        name: DEFAULT_CHARGE_SCHEDULE.name,
        notes: DEFAULT_CHARGE_SCHEDULE.notes,
      },
      db,
    );
    await schedules.insertRules(schedule.id, normalised, db);
    const activated = await schedules.activateDraft(schedule.id, { now: new Date() }, db);

    invalidateScheduleCache();
    return {
      created: true,
      scheduleId: activated.id,
      version: activated.version,
      status: activated.status,
      rules: normalised.length,
    };
  };

  if (client) return run(client);
  const result = await withTransaction(run);
  invalidateScheduleCache();
  return result;
}
