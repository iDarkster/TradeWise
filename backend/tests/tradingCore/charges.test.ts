import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  closeDb,
  createDraftSchedule,
  createUser,
  db,
  deleteUsers,
  ensureTradingSchema,
  resetTradingData,
  sqlError,
} from "./helpers/tradingDb.js";

let userId: string;

function addRule(scheduleId: string, overrides: { component?: string; order?: number } = {}) {
  return db().query(
    `INSERT INTO charge_rules
       (schedule_id, component_code, label, side, calc_type, rate, display_order)
     VALUES ($1, $2, 'Rule', 'BOTH', 'PERCENT', 0.1, $3)`,
    [scheduleId, overrides.component ?? "BROKERAGE", overrides.order ?? 1],
  );
}

describe("charge schedules and rules", () => {
  beforeAll(ensureTradingSchema);
  beforeEach(async () => {
    await resetTradingData();
    userId = await createUser();
  });
  afterAll(async () => {
    await resetTradingData();
    await deleteUsers([userId]);
    await closeDb();
  });

  it("allows only one active schedule per segment", async () => {
    const first = await createDraftSchedule(1);
    const second = await createDraftSchedule(2);
    await db().query(
      `UPDATE charge_schedules SET status = 'active', effective_from = now(), activated_by = $2 WHERE id = $1`,
      [first, userId],
    );
    const error = await sqlError(
      `UPDATE charge_schedules SET status = 'active', effective_from = now() WHERE id = $1`,
      [second],
    );
    expect(error.code).toBe("23505");
    expect(error.message).toContain("charge_schedules_one_active_idx");
  });

  it("keeps a draft from carrying an effective date", async () => {
    const scheduleId = await createDraftSchedule();
    const error = await sqlError(
      `UPDATE charge_schedules SET effective_from = now() WHERE id = $1`,
      [scheduleId],
    );
    expect(error.code).toBe("23514");
  });

  it("rejects rule edits once the schedule is not a draft", async () => {
    const scheduleId = await createDraftSchedule();
    await addRule(scheduleId);
    await db().query(
      `UPDATE charge_schedules SET status = 'active', effective_from = now() WHERE id = $1`,
      [scheduleId],
    );

    const insert = await sqlError(
      `INSERT INTO charge_rules
         (schedule_id, component_code, label, side, calc_type, rate, display_order)
       VALUES ($1, 'STT', 'STT', 'SELL', 'PERCENT', 0.025, 2)`,
      [scheduleId],
    );
    expect(insert.code).toBe("23001");
    expect(insert.message).toContain("immutable");

    const update = await sqlError(
      `UPDATE charge_rules SET label = 'changed' WHERE schedule_id = $1`,
      [scheduleId],
    );
    expect(update.code).toBe("23001");
  });

  it("only allows draft -> active -> retired", async () => {
    const scheduleId = await createDraftSchedule();

    const draftToRetired = await sqlError(
      `UPDATE charge_schedules SET status = 'retired', effective_to = now() WHERE id = $1`,
      [scheduleId],
    );
    expect(draftToRetired.code).toBe("23001");

    await db().query(
      `UPDATE charge_schedules SET status = 'active', effective_from = now() WHERE id = $1`,
      [scheduleId],
    );

    const rename = await sqlError(`UPDATE charge_schedules SET name = 'renamed' WHERE id = $1`, [scheduleId]);
    expect(rename.code).toBe("23001");

    const backToDraft = await sqlError(
      `UPDATE charge_schedules SET status = 'draft', effective_from = NULL WHERE id = $1`,
      [scheduleId],
    );
    expect(backToDraft.code).toBe("23001");

    await db().query(
      `UPDATE charge_schedules SET status = 'retired', effective_to = now() + interval '1 day' WHERE id = $1`,
      [scheduleId],
    );
    const retiredRow = await db().query<{ status: string }>(
      `SELECT status::text AS status FROM charge_schedules WHERE id = $1`,
      [scheduleId],
    );
    expect(retiredRow.rows[0]?.status).toBe("retired");
  });

  it("refuses to delete a schedule that is no longer a draft", async () => {
    const scheduleId = await createDraftSchedule();
    await db().query(
      `UPDATE charge_schedules SET status = 'active', effective_from = now() WHERE id = $1`,
      [scheduleId],
    );
    const error = await sqlError(`DELETE FROM charge_schedules WHERE id = $1`, [scheduleId]);
    expect(error.code).toBe("23001");
  });

  it("cascades rules when a draft schedule is deleted", async () => {
    const scheduleId = await createDraftSchedule();
    await addRule(scheduleId, { component: "BROKERAGE", order: 1 });
    await addRule(scheduleId, { component: "STT", order: 2 });

    await db().query(`DELETE FROM charge_schedules WHERE id = $1`, [scheduleId]);
    const rules = await db().query<{ count: string }>(
      `SELECT count(*)::text AS count FROM charge_rules WHERE schedule_id = $1`,
      [scheduleId],
    );
    expect(rules.rows[0]?.count).toBe("0");
  });

  it("enforces the GST rule shape and one rule per display position", async () => {
    const scheduleId = await createDraftSchedule();
    await addRule(scheduleId, { component: "BROKERAGE", order: 1 });

    const duplicateOrder = await sqlError(
      `INSERT INTO charge_rules
         (schedule_id, component_code, label, side, calc_type, rate, display_order)
       VALUES ($1, 'STT', 'STT', 'SELL', 'PERCENT', 0.025, 1)`,
      [scheduleId],
    );
    expect(duplicateOrder.code).toBe("23505");

    const badGst = await sqlError(
      `INSERT INTO charge_rules
         (schedule_id, component_code, label, side, calc_type, rate, display_order)
       VALUES ($1, 'GST', 'GST', 'BUY', 'PERCENT', 18, 2)`,
      [scheduleId],
    );
    expect(badGst.code).toBe("23514");
  });
});
