import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";
import {
  createUserDirect,
  removeTrackedUsers,
  sessionCookie,
  trackUser,
  type CreatedUser,
} from "./helpers/testData.js";

describe("M2 Admin Scenario & Candle Management (/api/admin/scenarios)", () => {
  let adminUser: CreatedUser;
  let learnerUser: CreatedUser;
  let adminCookie: string;
  let adminCsrf: string;
  let learnerCookie: string;

  let moduleId: string;
  let lessonId: string;
  const createdScenarioIds: string[] = [];

  beforeAll(async () => {
    adminUser = trackUser(await createUserDirect({ role: "ADMIN" }));
    learnerUser = trackUser(await createUserDirect({ role: "USER" }));

    const adminLogin = await request(app).post("/api/auth/login").send({
      identifier: adminUser.email,
      password: adminUser.password,
    });
    adminCookie = sessionCookie(adminLogin);
    adminCsrf = adminLogin.body.data.csrfToken;

    const learnerLogin = await request(app).post("/api/auth/login").send({
      identifier: learnerUser.email,
      password: learnerUser.password,
    });
    learnerCookie = sessionCookie(learnerLogin);

    const mod = await prisma.module.create({
      data: {
        title: "Scenario Test Module",
        slug: `scen-mod-${randomUUID().slice(0, 8)}`,
        status: "PUBLISHED",
        publishedAt: new Date(),
        orderIndex: 10,
        createdById: adminUser.id,
        updatedById: adminUser.id,
      },
    });
    moduleId = mod.id;

    const lesson = await prisma.lesson.create({
      data: {
        moduleId,
        title: "Scenario Test Lesson",
        slug: `scen-lesson-${randomUUID().slice(0, 8)}`,
        status: "PUBLISHED",
        publishedAt: new Date(),
        orderIndex: 10,
        createdById: adminUser.id,
        updatedById: adminUser.id,
      },
    });
    lessonId = lesson.id;
  });

  afterAll(async () => {
    await prisma.lessonContentBlock.deleteMany({ where: { lessonId } });
    if (createdScenarioIds.length > 0) {
      await prisma.marketScenario.deleteMany({
        where: { id: { in: createdScenarioIds } },
      });
    }
    await removeTrackedUsers();
  });

  it("blocks non-admin access to /api/admin/scenarios", async () => {
    const res = await request(app)
      .get("/api/admin/scenarios")
      .set("Cookie", learnerCookie);
    expect(res.status).toBe(403);
  });

  it("creates, searches, updates metadata, authors/reorders candles, and enforces OHLC/volume/sequence validation", async () => {
    const createRes = await request(app)
      .post("/api/admin/scenarios")
      .set("Cookie", adminCookie)
      .set("X-CSRF-Token", adminCsrf)
      .send({
        name: "Morning Star Reversal",
        description: "Three-candle bullish reversal setup.",
        scenarioType: "REVERSAL",
        difficulty: "INTERMEDIATE",
        timeframe: "1h",
      });
    expect(createRes.status).toBe(201);
    const scenarioId = createRes.body.data.scenario.id;
    createdScenarioIds.push(scenarioId);

    // Search scenarios
    const searchRes = await request(app)
      .get("/api/admin/scenarios?search=Morning")
      .set("Cookie", adminCookie);
    expect(searchRes.status).toBe(200);
    expect(
      searchRes.body.data.scenarios.some((s: { id: string }) => s.id === scenarioId),
    ).toBe(true);

    // Update metadata
    const patchRes = await request(app)
      .patch(`/api/admin/scenarios/${scenarioId}`)
      .set("Cookie", adminCookie)
      .set("X-CSRF-Token", adminCsrf)
      .send({ timeframe: "4h", difficulty: "ADVANCED" });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.scenario.timeframe).toBe("4h");
    expect(patchRes.body.data.scenario.difficulty).toBe("ADVANCED");

    // Reject invalid OHLC (high < max(open, close))
    const badHighRes = await request(app)
      .put(`/api/admin/scenarios/${scenarioId}/candles`)
      .set("Cookie", adminCookie)
      .set("X-CSRF-Token", adminCsrf)
      .send({
        candles: [
          {
            sequenceIndex: 0,
            timestamp: "2026-01-01T09:00:00Z",
            open: 100,
            high: 99,
            low: 95,
            close: 102,
            volume: 500,
          },
        ],
      });
    expect(badHighRes.status).toBe(400);

    // Reject negative volume
    const badVolRes = await request(app)
      .put(`/api/admin/scenarios/${scenarioId}/candles`)
      .set("Cookie", adminCookie)
      .set("X-CSRF-Token", adminCsrf)
      .send({
        candles: [
          {
            sequenceIndex: 0,
            timestamp: "2026-01-01T09:00:00Z",
            open: 100,
            high: 105,
            low: 95,
            close: 102,
            volume: -10,
          },
        ],
      });
    expect(badVolRes.status).toBe(400);

    // Reject duplicate sequenceIndex
    const dupSeqRes = await request(app)
      .put(`/api/admin/scenarios/${scenarioId}/candles`)
      .set("Cookie", adminCookie)
      .set("X-CSRF-Token", adminCsrf)
      .send({
        candles: [
          {
            sequenceIndex: 0,
            timestamp: "2026-01-01T09:00:00Z",
            open: 100,
            high: 105,
            low: 95,
            close: 102,
            volume: 100,
          },
          {
            sequenceIndex: 0,
            timestamp: "2026-01-01T13:00:00Z",
            open: 102,
            high: 106,
            low: 101,
            close: 104,
            volume: 200,
          },
        ],
      });
    expect(dupSeqRes.status).toBe(400);

    // Save 2 valid candles
    const batchRes = await request(app)
      .put(`/api/admin/scenarios/${scenarioId}/candles`)
      .set("Cookie", adminCookie)
      .set("X-CSRF-Token", adminCsrf)
      .send({
        candles: [
          {
            sequenceIndex: 0,
            timestamp: "2026-01-01T09:00:00Z",
            open: 100,
            high: 105,
            low: 98,
            close: 99,
            volume: 1200,
          },
          {
            sequenceIndex: 1,
            timestamp: "2026-01-01T13:00:00Z",
            open: 99,
            high: 107,
            low: 97,
            close: 106,
            volume: 2400,
          },
        ],
      });
    expect(batchRes.status).toBe(200);
    expect(batchRes.body.data.scenario.candles).toHaveLength(2);

    // Attach to a LessonContentBlock -> prevents deletion (409) and enables learner playback
    await prisma.lessonContentBlock.create({
      data: {
        lessonId,
        type: "SCENARIO",
        orderIndex: 10,
        scenarioId,
        config: { interactive: true, initialCandlesVisible: 1, showVolume: true },
      },
    });

    const delBlocked = await request(app)
      .delete(`/api/admin/scenarios/${scenarioId}`)
      .set("Cookie", adminCookie)
      .set("X-CSRF-Token", adminCsrf);
    expect(delBlocked.status).toBe(409);

    // Existing learner scenario delivery endpoint works seamlessly
    const learnerScenRes = await request(app)
      .get(`/api/learning/lessons/${lessonId}/scenarios/${scenarioId}`)
      .set("Cookie", learnerCookie);
    expect(learnerScenRes.status).toBe(200);
    expect(learnerScenRes.body.data.scenario.candles).toHaveLength(2);
  });

  it("deletes an unreferenced scenario cleanly and cascades its candles", async () => {
    const createRes = await request(app)
      .post("/api/admin/scenarios")
      .set("Cookie", adminCookie)
      .set("X-CSRF-Token", adminCsrf)
      .send({
        name: "Temporary Scenario",
        description: "To be deleted",
        scenarioType: "TEST",
        difficulty: "BEGINNER",
        timeframe: "1D",
      });
    const tempId = createRes.body.data.scenario.id;

    await request(app)
      .post(`/api/admin/scenarios/${tempId}/candles`)
      .set("Cookie", adminCookie)
      .set("X-CSRF-Token", adminCsrf)
      .send({
        candle: {
          timestamp: "2026-01-01T00:00:00Z",
          open: 10,
          high: 12,
          low: 9,
          close: 11,
          volume: 100,
        },
      });

    const delRes = await request(app)
      .delete(`/api/admin/scenarios/${tempId}`)
      .set("Cookie", adminCookie)
      .set("X-CSRF-Token", adminCsrf);
    expect(delRes.status).toBe(204);

    const remainingCandles = await prisma.scenarioCandle.count({
      where: { scenarioId: tempId },
    });
    expect(remainingCandles).toBe(0);
  });
});
