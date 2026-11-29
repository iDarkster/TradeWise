import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { app } from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";
import {
  clearRateLimits,
  createUserDirect,
  loginViaApi,
  removeTrackedUsers,
  trackUser,
  VALID_PASSWORD,
} from "./helpers/testData.js";

const createdModuleIds: string[] = [];
const createdScenarioIds: string[] = [];

afterAll(async () => {
  if (createdModuleIds.length > 0) {
    const lessons = await prisma.lesson.findMany({
      where: { moduleId: { in: createdModuleIds } },
      select: { id: true },
    });
    const lessonIds = lessons.map((l) => l.id);

    if (lessonIds.length > 0) {
      await prisma.lessonProgress.deleteMany({
        where: { lessonId: { in: lessonIds } },
      });
      await prisma.lessonContentBlock.deleteMany({
        where: { lessonId: { in: lessonIds } },
      });
      await prisma.lessonScenario.deleteMany({
        where: { lessonId: { in: lessonIds } },
      });
      await prisma.lesson.deleteMany({
        where: { id: { in: lessonIds } },
      });
    }

    await prisma.module.deleteMany({
      where: { id: { in: createdModuleIds } },
    });
  }

  if (createdScenarioIds.length > 0) {
    await prisma.scenarioCandle.deleteMany({
      where: { scenarioId: { in: createdScenarioIds } },
    });
    await prisma.marketScenario.deleteMany({
      where: { id: { in: createdScenarioIds } },
    });
  }

  await removeTrackedUsers();
  await prisma.$disconnect();
});

beforeEach(async () => {
  await clearRateLimits();
});

async function createAdminSession(): Promise<{
  admin: { id: string; email: string; username: string };
  cookie: string;
  csrfToken: string;
}> {
  const admin = trackUser(await createUserDirect({ role: "ADMIN" }));
  const session = await loginViaApi(admin.email, VALID_PASSWORD);
  return { admin, cookie: session.cookie, csrfToken: session.csrfToken };
}

async function createLearnerSession(): Promise<{
  learner: { id: string; email: string; username: string };
  cookie: string;
  csrfToken: string;
}> {
  const learner = trackUser(await createUserDirect({ role: "USER" }));
  const session = await loginViaApi(learner.email, VALID_PASSWORD);
  return { learner, cookie: session.cookie, csrfToken: session.csrfToken };
}

describe("Admin Module Management API", () => {
  describe("Authentication & Authorization Gates", () => {
    it("rejects unauthenticated requests with 401", async () => {
      const res = await request(app).get("/api/admin/modules");
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe("UNAUTHENTICATED");
    });

    it("rejects non-admin (learner) requests with 403", async () => {
      const { cookie } = await createLearnerSession();
      const res = await request(app)
        .get("/api/admin/modules")
        .set("Cookie", cookie);

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe("FORBIDDEN");
    });

    it("rejects mutating requests without CSRF token", async () => {
      const { cookie } = await createAdminSession();
      const res = await request(app)
        .post("/api/admin/modules")
        .set("Cookie", cookie)
        .send({ title: "No CSRF Module" });

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe("CSRF_TOKEN_INVALID");
    });
  });

  describe("POST /api/admin/modules (Create Module)", () => {
    it("creates a module in DRAFT status with auto-generated slug and orderIndex", async () => {
      const { cookie, csrfToken, admin } = await createAdminSession();
      const uniqueSuffix = randomUUID().slice(0, 8);
      const title = `Intro to Candlesticks ${uniqueSuffix}`;
      const res = await request(app)
        .post("/api/admin/modules")
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken)
        .send({
          title,
          description: "Learn the fundamentals of Japanese candlesticks.",
        });

      expect(res.status).toBe(201);
      expect(res.body.data.module).toBeDefined();
      const mod = res.body.data.module;
      createdModuleIds.push(mod.id);

      expect(mod.title).toBe(title);
      expect(mod.slug).toBe(`intro-to-candlesticks-${uniqueSuffix}`);
      expect(mod.description).toBe("Learn the fundamentals of Japanese candlesticks.");
      expect(mod.status).toBe("DRAFT");
      expect(mod.orderIndex).toBeGreaterThanOrEqual(100);
      expect(mod.createdById).toBe(admin.id);
      expect(mod.publishedAt).toBeNull();
    });

    it("creates a module with explicit custom slug and orderIndex", async () => {
      const { cookie, csrfToken } = await createAdminSession();
      const customSlug = `custom-slug-${randomUUID().slice(0, 8)}`;
      const res = await request(app)
        .post("/api/admin/modules")
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken)
        .send({
          title: "Custom Module",
          slug: customSlug,
          orderIndex: 250,
        });

      expect(res.status).toBe(201);
      const mod = res.body.data.module;
      createdModuleIds.push(mod.id);

      expect(mod.slug).toBe(customSlug);
      expect(mod.orderIndex).toBe(250);
    });

    it("automatically resolves slug collisions when slug is auto-generated", async () => {
      const { cookie, csrfToken } = await createAdminSession();
      const title = `Duplicate Title ${randomUUID().slice(0, 8)}`;

      const res1 = await request(app)
        .post("/api/admin/modules")
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken)
        .send({ title });

      expect(res1.status).toBe(201);
      createdModuleIds.push(res1.body.data.module.id);

      const res2 = await request(app)
        .post("/api/admin/modules")
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken)
        .send({ title });

      expect(res2.status).toBe(201);
      createdModuleIds.push(res2.body.data.module.id);

      expect(res1.body.data.module.slug).not.toBe(res2.body.data.module.slug);
      expect(res2.body.data.module.slug.startsWith(`${res1.body.data.module.slug}-`)).toBe(true);
    });

    it("rejects duplicate explicit slug with 409", async () => {
      const { cookie, csrfToken } = await createAdminSession();
      const explicitSlug = `fixed-slug-${randomUUID().slice(0, 8)}`;

      const res1 = await request(app)
        .post("/api/admin/modules")
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken)
        .send({ title: "Explicit 1", slug: explicitSlug });

      expect(res1.status).toBe(201);
      createdModuleIds.push(res1.body.data.module.id);

      const res2 = await request(app)
        .post("/api/admin/modules")
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken)
        .send({ title: "Explicit 2", slug: explicitSlug });

      expect(res2.status).toBe(409);
      expect(res2.body.error.code).toBe("CONFLICT");
      expect(res2.body.error.message).toContain("slug");
    });

    it("validates input fields strictly", async () => {
      const { cookie, csrfToken } = await createAdminSession();
      const res = await request(app)
        .post("/api/admin/modules")
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken)
        .send({
          title: "   ",
          slug: "INVALID SLUG WITH UPPERCASE",
          orderIndex: -10,
        });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
      const fields = Object.keys(res.body.error.details.fields);
      expect(fields).toContain("title");
      expect(fields).toContain("slug");
      expect(fields).toContain("orderIndex");
    });
  });

  describe("GET /api/admin/modules (List Modules)", () => {
    it("returns paginated list with lesson counts and filtering", async () => {
      const { cookie, csrfToken } = await createAdminSession();
      const uniqueSuffix = randomUUID().slice(0, 6);

      // Create two modules with search keyword
      const res1 = await request(app)
        .post("/api/admin/modules")
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken)
        .send({ title: `SearchKey Alpha ${uniqueSuffix}` });
      createdModuleIds.push(res1.body.data.module.id);

      const res2 = await request(app)
        .post("/api/admin/modules")
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken)
        .send({ title: `SearchKey Beta ${uniqueSuffix}` });
      createdModuleIds.push(res2.body.data.module.id);

      // List with search
      const listRes = await request(app)
        .get(`/api/admin/modules?search=SearchKey&status=DRAFT&limit=10`)
        .set("Cookie", cookie);

      expect(listRes.status).toBe(200);
      expect(listRes.body.data.modules).toBeInstanceOf(Array);
      expect(listRes.body.data.pagination).toBeDefined();
      expect(listRes.body.data.pagination.total).toBeGreaterThanOrEqual(2);

      const found = listRes.body.data.modules.filter((m: { title: string }) =>
        m.title.includes(uniqueSuffix)
      );
      expect(found).toHaveLength(2);
      expect(found[0].lessonCount).toBe(0);
    });
  });

  describe("GET /api/admin/modules/:id (Module Details)", () => {
    it("returns module details with author details and child lessons", async () => {
      const { cookie, csrfToken, admin } = await createAdminSession();
      const createRes = await request(app)
        .post("/api/admin/modules")
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken)
        .send({ title: "Details Test Module" });
      const modId = createRes.body.data.module.id;
      createdModuleIds.push(modId);

      const res = await request(app)
        .get(`/api/admin/modules/${modId}`)
        .set("Cookie", cookie);

      expect(res.status).toBe(200);
      expect(res.body.data.module.id).toBe(modId);
      expect(res.body.data.module.createdBy.id).toBe(admin.id);
      expect(res.body.data.module.createdBy.profile.username).toBe(admin.username);
      expect(res.body.data.module.lessons).toEqual([]);
    });

    it("returns 404 for non-existent module ID", async () => {
      const { cookie } = await createAdminSession();
      const res = await request(app)
        .get(`/api/admin/modules/${randomUUID()}`)
        .set("Cookie", cookie);

      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe("NOT_FOUND");
    });
  });

  describe("PATCH /api/admin/modules/:id (Update Module)", () => {
    it("updates draft module metadata successfully", async () => {
      const { cookie, csrfToken, admin } = await createAdminSession();
      const createRes = await request(app)
        .post("/api/admin/modules")
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken)
        .send({ title: "Original Draft Title" });
      const modId = createRes.body.data.module.id;
      createdModuleIds.push(modId);

      const res = await request(app)
        .patch(`/api/admin/modules/${modId}`)
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken)
        .send({
          title: "Updated Draft Title",
          description: "Updated description text.",
          orderIndex: 500,
        });

      expect(res.status).toBe(200);
      expect(res.body.data.module.title).toBe("Updated Draft Title");
      expect(res.body.data.module.description).toBe("Updated description text.");
      expect(res.body.data.module.orderIndex).toBe(500);
      expect(res.body.data.module.updatedById).toBe(admin.id);
    });

    it("enforces unpublish-before-edit: rejects edit of PUBLISHED module with 409", async () => {
      const { cookie, csrfToken, admin } = await createAdminSession();
      const mod = await prisma.module.create({
        data: {
          title: "Direct Published Module",
          slug: `pub-mod-${randomUUID().slice(0, 8)}`,
          status: "PUBLISHED",
          publishedAt: new Date(),
          createdById: admin.id,
          updatedById: admin.id,
        },
      });
      createdModuleIds.push(mod.id);

      const res = await request(app)
        .patch(`/api/admin/modules/${mod.id}`)
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken)
        .send({ title: "Attempted Edit on Published" });

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe("CONFLICT");
      expect(res.body.error.message).toContain("Unpublish to draft before editing");
    });
  });

  describe("POST /api/admin/modules/:id/publish (Publishing Lifecycle)", () => {
    it("rejects initial publish if initialLessonIds is missing or empty", async () => {
      const { cookie, csrfToken, admin } = await createAdminSession();
      const mod = await prisma.module.create({
        data: {
          title: "Draft With No Published Lessons",
          slug: `draft-no-pub-${randomUUID().slice(0, 8)}`,
          status: "DRAFT",
          createdById: admin.id,
          updatedById: admin.id,
        },
      });
      createdModuleIds.push(mod.id);

      const resNoBody = await request(app)
        .post(`/api/admin/modules/${mod.id}/publish`)
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken)
        .send({});

      expect(resNoBody.status).toBe(409);
      expect(resNoBody.body.error.message).toContain("initialLessonIds");

      const resEmpty = await request(app)
        .post(`/api/admin/modules/${mod.id}/publish`)
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken)
        .send({ initialLessonIds: [] });

      expect(resEmpty.status).toBe(400);
      expect(resEmpty.body.error.code).toBe("VALIDATION_ERROR");
      expect(resEmpty.body.error.details.fields).toHaveProperty("initialLessonIds");
    });

    it("rejects publish if a selected lesson does not belong to the module", async () => {
      const { cookie, csrfToken, admin } = await createAdminSession();
      const mod1 = await prisma.module.create({
        data: {
          title: "Module 1",
          slug: `mod1-${randomUUID().slice(0, 8)}`,
          status: "DRAFT",
          createdById: admin.id,
          updatedById: admin.id,
        },
      });
      const mod2 = await prisma.module.create({
        data: {
          title: "Module 2",
          slug: `mod2-${randomUUID().slice(0, 8)}`,
          status: "DRAFT",
          createdById: admin.id,
          updatedById: admin.id,
        },
      });
      createdModuleIds.push(mod1.id, mod2.id);

      const otherLesson = await prisma.lesson.create({
        data: {
          moduleId: mod2.id,
          title: "Foreign Lesson",
          slug: `foreign-les-${randomUUID().slice(0, 8)}`,
          status: "DRAFT",
          orderIndex: 100,
          createdById: admin.id,
          updatedById: admin.id,
        },
      });

      const res = await request(app)
        .post(`/api/admin/modules/${mod1.id}/publish`)
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken)
        .send({ initialLessonIds: [otherLesson.id] });

      expect(res.status).toBe(409);
      expect(res.body.error.message).toContain("does not belong to this module");
    });

    it("rejects publish if a selected lesson has 0 content blocks", async () => {
      const { cookie, csrfToken, admin } = await createAdminSession();
      const mod = await prisma.module.create({
        data: {
          title: "Empty Lesson Module",
          slug: `empty-les-mod-${randomUUID().slice(0, 8)}`,
          status: "DRAFT",
          createdById: admin.id,
          updatedById: admin.id,
        },
      });
      createdModuleIds.push(mod.id);

      const lesson = await prisma.lesson.create({
        data: {
          moduleId: mod.id,
          title: "Lesson With No Blocks",
          slug: `no-blocks-${randomUUID().slice(0, 8)}`,
          status: "DRAFT",
          orderIndex: 100,
          createdById: admin.id,
          updatedById: admin.id,
        },
      });

      const res = await request(app)
        .post(`/api/admin/modules/${mod.id}/publish`)
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken)
        .send({ initialLessonIds: [lesson.id] });

      expect(res.status).toBe(409);
      expect(res.body.error.message).toContain("must contain at least one content block");
    });

    it("rejects publish if a lesson has a SCENARIO block with 0 scenario candles", async () => {
      const { cookie, csrfToken, admin } = await createAdminSession();
      const mod = await prisma.module.create({
        data: {
          title: "Scenario Gate Module",
          slug: `scen-gate-${randomUUID().slice(0, 8)}`,
          status: "DRAFT",
          createdById: admin.id,
          updatedById: admin.id,
        },
      });
      createdModuleIds.push(mod.id);

      const scenario = await prisma.marketScenario.create({
        data: {
          name: "Empty Scenario",
          description: "No candles",
          scenarioType: "TREND_FOLLOWING",
          difficulty: "BEGINNER",
          generationType: "ADMIN_CREATED",
          timeframe: "1D",
        },
      });
      createdScenarioIds.push(scenario.id);

      const lesson = await prisma.lesson.create({
        data: {
          moduleId: mod.id,
          title: "Scenario Lesson",
          slug: `scen-les-${randomUUID().slice(0, 8)}`,
          status: "DRAFT",
          orderIndex: 100,
          createdById: admin.id,
          updatedById: admin.id,
        },
      });

      await prisma.lessonContentBlock.create({
        data: {
          lessonId: lesson.id,
          type: "SCENARIO",
          orderIndex: 10,
          scenarioId: scenario.id,
        },
      });

      const res = await request(app)
        .post(`/api/admin/modules/${mod.id}/publish`)
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken)
        .send({ initialLessonIds: [lesson.id] });

      expect(res.status).toBe(409);
      expect(res.body.error.message).toContain("must contain at least one candle");
    });

    it("atomically publishes module and selected lessons when valid", async () => {
      const { cookie, csrfToken, admin } = await createAdminSession();
      const mod = await prisma.module.create({
        data: {
          title: "Atomic Publish Module",
          slug: `atomic-pub-${randomUUID().slice(0, 8)}`,
          status: "DRAFT",
          createdById: admin.id,
          updatedById: admin.id,
        },
      });
      createdModuleIds.push(mod.id);

      const lesson1 = await prisma.lesson.create({
        data: {
          moduleId: mod.id,
          title: "Ready Lesson 1",
          slug: `ready-les1-${randomUUID().slice(0, 8)}`,
          status: "DRAFT",
          orderIndex: 100,
          createdById: admin.id,
          updatedById: admin.id,
        },
      });

      await prisma.lessonContentBlock.create({
        data: {
          lessonId: lesson1.id,
          type: "MARKDOWN",
          orderIndex: 10,
          markdownContent: "# Markdown Content",
        },
      });

      const lesson2 = await prisma.lesson.create({
        data: {
          moduleId: mod.id,
          title: "Draft Lesson 2 (Stays Draft)",
          slug: `draft-les2-${randomUUID().slice(0, 8)}`,
          status: "DRAFT",
          orderIndex: 200,
          createdById: admin.id,
          updatedById: admin.id,
        },
      });

      const res = await request(app)
        .post(`/api/admin/modules/${mod.id}/publish`)
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken)
        .send({ initialLessonIds: [lesson1.id] });

      expect(res.status).toBe(200);
      expect(res.body.data.module.status).toBe("PUBLISHED");
      expect(res.body.data.module.publishedAt).not.toBeNull();

      // Check DB state
      const dbMod = await prisma.module.findUniqueOrThrow({ where: { id: mod.id } });
      expect(dbMod.status).toBe("PUBLISHED");

      const dbL1 = await prisma.lesson.findUniqueOrThrow({ where: { id: lesson1.id } });
      expect(dbL1.status).toBe("PUBLISHED");
      expect(dbL1.publishedAt).not.toBeNull();

      const dbL2 = await prisma.lesson.findUniqueOrThrow({ where: { id: lesson2.id } });
      expect(dbL2.status).toBe("DRAFT");
      expect(dbL2.publishedAt).toBeNull();
    });

    it("republishes without initialLessonIds if module already has published lessons", async () => {
      const { cookie, csrfToken, admin } = await createAdminSession();
      const mod = await prisma.module.create({
        data: {
          title: "Republish Module",
          slug: `repub-mod-${randomUUID().slice(0, 8)}`,
          status: "DRAFT", // previously unpublished
          createdById: admin.id,
          updatedById: admin.id,
        },
      });
      createdModuleIds.push(mod.id);

      await prisma.lesson.create({
        data: {
          moduleId: mod.id,
          title: "Already Published Lesson",
          slug: `already-pub-${randomUUID().slice(0, 8)}`,
          status: "PUBLISHED",
          publishedAt: new Date(),
          orderIndex: 100,
          createdById: admin.id,
          updatedById: admin.id,
        },
      });

      const res = await request(app)
        .post(`/api/admin/modules/${mod.id}/publish`)
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken)
        .send({});

      expect(res.status).toBe(200);
      expect(res.body.data.module.status).toBe("PUBLISHED");
    });
  });

  describe("POST /api/admin/modules/:id/unpublish (Unpublishing Workflow)", () => {
    it("unpublishes module back to DRAFT while leaving child lesson status intact", async () => {
      const { cookie, csrfToken, admin } = await createAdminSession();
      const mod = await prisma.module.create({
        data: {
          title: "Unpublish Target",
          slug: `unpub-target-${randomUUID().slice(0, 8)}`,
          status: "PUBLISHED",
          publishedAt: new Date(),
          createdById: admin.id,
          updatedById: admin.id,
        },
      });
      createdModuleIds.push(mod.id);

      const lesson = await prisma.lesson.create({
        data: {
          moduleId: mod.id,
          title: "Published Child",
          slug: `pub-child-${randomUUID().slice(0, 8)}`,
          status: "PUBLISHED",
          publishedAt: new Date(),
          orderIndex: 100,
          createdById: admin.id,
          updatedById: admin.id,
        },
      });

      const res = await request(app)
        .post(`/api/admin/modules/${mod.id}/unpublish`)
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken);

      expect(res.status).toBe(200);
      expect(res.body.data.module.status).toBe("DRAFT");

      // Verify DB: module is draft, child lesson is still PUBLISHED
      const dbMod = await prisma.module.findUniqueOrThrow({ where: { id: mod.id } });
      expect(dbMod.status).toBe("DRAFT");

      const dbLesson = await prisma.lesson.findUniqueOrThrow({ where: { id: lesson.id } });
      expect(dbLesson.status).toBe("PUBLISHED");
    });

    it("rejects unpublishing a non-published module with 409", async () => {
      const { cookie, csrfToken, admin } = await createAdminSession();
      const mod = await prisma.module.create({
        data: {
          title: "Draft Unpublish Attempt",
          slug: `draft-unpub-${randomUUID().slice(0, 8)}`,
          status: "DRAFT",
          createdById: admin.id,
          updatedById: admin.id,
        },
      });
      createdModuleIds.push(mod.id);

      const res = await request(app)
        .post(`/api/admin/modules/${mod.id}/unpublish`)
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken);

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe("CONFLICT");
    });
  });

  describe("POST /api/admin/modules/:id/archive (Archiving Workflow)", () => {
    it("archives module and all non-archived child lessons atomically without touching progress", async () => {
      const { cookie, csrfToken, admin } = await createAdminSession();
      const { learner } = await createLearnerSession();

      const mod = await prisma.module.create({
        data: {
          title: "Archive Target Module",
          slug: `archive-target-${randomUUID().slice(0, 8)}`,
          status: "PUBLISHED",
          publishedAt: new Date(),
          createdById: admin.id,
          updatedById: admin.id,
        },
      });
      createdModuleIds.push(mod.id);

      const lesson1 = await prisma.lesson.create({
        data: {
          moduleId: mod.id,
          title: "Published Child To Archive",
          slug: `arch-child-1-${randomUUID().slice(0, 8)}`,
          status: "PUBLISHED",
          orderIndex: 100,
          createdById: admin.id,
          updatedById: admin.id,
        },
      });

      const lesson2 = await prisma.lesson.create({
        data: {
          moduleId: mod.id,
          title: "Draft Child To Archive",
          slug: `arch-child-2-${randomUUID().slice(0, 8)}`,
          status: "DRAFT",
          orderIndex: 200,
          createdById: admin.id,
          updatedById: admin.id,
        },
      });

      // Create learner progress on lesson1
      await prisma.lessonProgress.create({
        data: {
          userId: learner.id,
          lessonId: lesson1.id,
          status: "COMPLETED",
          completedAt: new Date(),
        },
      });

      const res = await request(app)
        .post(`/api/admin/modules/${mod.id}/archive`)
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken);

      expect(res.status).toBe(200);
      expect(res.body.data.module.status).toBe("ARCHIVED");

      // Verify DB state
      const dbMod = await prisma.module.findUniqueOrThrow({ where: { id: mod.id } });
      expect(dbMod.status).toBe("ARCHIVED");

      const dbL1 = await prisma.lesson.findUniqueOrThrow({ where: { id: lesson1.id } });
      expect(dbL1.status).toBe("ARCHIVED");

      const dbL2 = await prisma.lesson.findUniqueOrThrow({ where: { id: lesson2.id } });
      expect(dbL2.status).toBe("ARCHIVED");

      // Verify learner progress is preserved untouched
      const progress = await prisma.lessonProgress.findUniqueOrThrow({
        where: {
          userId_lessonId: {
            userId: learner.id,
            lessonId: lesson1.id,
          },
        },
      });
      expect(progress.status).toBe("COMPLETED");
    });
  });

  describe("DELETE /api/admin/modules/:id (Delete Module)", () => {
    it("deletes an empty draft module successfully", async () => {
      const { cookie, csrfToken, admin } = await createAdminSession();
      const mod = await prisma.module.create({
        data: {
          title: "Empty Draft To Delete",
          slug: `empty-draft-${randomUUID().slice(0, 8)}`,
          status: "DRAFT",
          createdById: admin.id,
          updatedById: admin.id,
        },
      });

      const res = await request(app)
        .delete(`/api/admin/modules/${mod.id}`)
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken);

      expect(res.status).toBe(200);
      expect(res.body.data.id).toBe(mod.id);

      const exists = await prisma.module.findUnique({ where: { id: mod.id } });
      expect(exists).toBeNull();
    });

    it("rejects deletion of a PUBLISHED module with 409", async () => {
      const { cookie, csrfToken, admin } = await createAdminSession();
      const mod = await prisma.module.create({
        data: {
          title: "Published Module Delete",
          slug: `pub-del-${randomUUID().slice(0, 8)}`,
          status: "PUBLISHED",
          publishedAt: new Date(),
          createdById: admin.id,
          updatedById: admin.id,
        },
      });
      createdModuleIds.push(mod.id);

      const res = await request(app)
        .delete(`/api/admin/modules/${mod.id}`)
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken);

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe("CONFLICT");
      expect(res.body.error.message).toContain("Cannot delete a published module");
    });

    it("rejects deletion of a module that has child lessons with 409", async () => {
      const { cookie, csrfToken, admin } = await createAdminSession();
      const mod = await prisma.module.create({
        data: {
          title: "Module With Child Lesson",
          slug: `mod-with-child-${randomUUID().slice(0, 8)}`,
          status: "DRAFT",
          createdById: admin.id,
          updatedById: admin.id,
        },
      });
      createdModuleIds.push(mod.id);

      await prisma.lesson.create({
        data: {
          moduleId: mod.id,
          title: "Child Lesson",
          slug: `child-les-${randomUUID().slice(0, 8)}`,
          status: "DRAFT",
          orderIndex: 100,
          createdById: admin.id,
          updatedById: admin.id,
        },
      });

      const res = await request(app)
        .delete(`/api/admin/modules/${mod.id}`)
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken);

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe("CONFLICT");
      expect(res.body.error.message).toContain("contains lessons");
    });
  });
});
