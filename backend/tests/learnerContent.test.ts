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

async function createTestScenario(hasCandles = true) {
  const scenario = await prisma.marketScenario.create({
    data: {
      name: `Synthetic Scenario ${randomUUID().slice(0, 8)}`,
      description: "Educational candle pattern scenario",
      scenarioType: "REVERSAL",
      difficulty: "INTERMEDIATE",
      generationType: "ADMIN_CREATED",
      timeframe: "1D",
    },
  });
  createdScenarioIds.push(scenario.id);

  if (hasCandles) {
    for (let i = 0; i < 5; i++) {
      await prisma.scenarioCandle.create({
        data: {
          scenarioId: scenario.id,
          sequenceIndex: i,
          timestamp: new Date(`2026-01-0${i + 1}T00:00:00Z`),
          open: 100 + i,
          high: 105 + i,
          low: 95 + i,
          close: 102 + i,
          volume: 5000 + i * 1000,
        },
      });
    }
  }

  return scenario;
}

describe("Learner Learning & Scenario APIs (/api/learning)", () => {
  describe("Module Catalogue (GET /api/learning/modules)", () => {
    it("returns only PUBLISHED modules; DRAFT and ARCHIVED modules are hidden", async () => {
      const { admin } = await createAdminSession();
      const uniqueSuffix = randomUUID().slice(0, 6);

      // Create 1 Published Module with 1 Published Lesson
      const pubMod = await prisma.module.create({
        data: {
          title: `Published Catalogue Module ${uniqueSuffix}`,
          slug: `pub-cat-${uniqueSuffix}`,
          status: "PUBLISHED",
          publishedAt: new Date(),
          orderIndex: 10,
          createdById: admin.id,
          updatedById: admin.id,
        },
      });
      createdModuleIds.push(pubMod.id);

      await prisma.lesson.create({
        data: {
          moduleId: pubMod.id,
          title: "Published Lesson 1",
          slug: `pub-l1-${uniqueSuffix}`,
          status: "PUBLISHED",
          publishedAt: new Date(),
          orderIndex: 10,
          createdById: admin.id,
          updatedById: admin.id,
        },
      });

      // Also create a DRAFT lesson in pubMod (should not be counted in lessonCount)
      await prisma.lesson.create({
        data: {
          moduleId: pubMod.id,
          title: "Draft Lesson In Pub Mod",
          slug: `draft-l-${uniqueSuffix}`,
          status: "DRAFT",
          orderIndex: 20,
          createdById: admin.id,
          updatedById: admin.id,
        },
      });

      // Create a DRAFT module
      const draftMod = await prisma.module.create({
        data: {
          title: `Draft Module ${uniqueSuffix}`,
          slug: `draft-mod-${uniqueSuffix}`,
          status: "DRAFT",
          orderIndex: 20,
          createdById: admin.id,
          updatedById: admin.id,
        },
      });
      createdModuleIds.push(draftMod.id);

      // Create an ARCHIVED module
      const archMod = await prisma.module.create({
        data: {
          title: `Archived Module ${uniqueSuffix}`,
          slug: `arch-mod-${uniqueSuffix}`,
          status: "ARCHIVED",
          orderIndex: 30,
          createdById: admin.id,
          updatedById: admin.id,
        },
      });
      createdModuleIds.push(archMod.id);

      // Public unauthenticated request
      const res = await request(app).get(
        `/api/learning/modules?search=${uniqueSuffix}`,
      );

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.modules).toHaveLength(1);

      const mod = res.body.data.modules[0];
      expect(mod.id).toBe(pubMod.id);
      expect(mod.title).toBe(`Published Catalogue Module ${uniqueSuffix}`);
      // lessonCount must only count published lessons
      expect(mod.lessonCount).toBe(1);
      // Admin audit/creator fields must not be leaked
      expect(mod.createdById).toBeUndefined();
      expect(mod.updatedById).toBeUndefined();
    });

    it("attaches completedLessonCount when learner is authenticated", async () => {
      const { admin } = await createAdminSession();
      const { learner, cookie } = await createLearnerSession();
      const uniqueSuffix = randomUUID().slice(0, 6);

      const mod = await prisma.module.create({
        data: {
          title: `Progress Module ${uniqueSuffix}`,
          slug: `prog-mod-${uniqueSuffix}`,
          status: "PUBLISHED",
          publishedAt: new Date(),
          orderIndex: 10,
          createdById: admin.id,
          updatedById: admin.id,
        },
      });
      createdModuleIds.push(mod.id);

      const l1 = await prisma.lesson.create({
        data: {
          moduleId: mod.id,
          title: "Lesson 1",
          slug: `l1-${uniqueSuffix}`,
          status: "PUBLISHED",
          publishedAt: new Date(),
          orderIndex: 10,
          createdById: admin.id,
          updatedById: admin.id,
        },
      });

      await prisma.lesson.create({
        data: {
          moduleId: mod.id,
          title: "Lesson 2",
          slug: `l2-${uniqueSuffix}`,
          status: "PUBLISHED",
          publishedAt: new Date(),
          orderIndex: 20,
          createdById: admin.id,
          updatedById: admin.id,
        },
      });

      // Complete l1 for this learner
      await prisma.lessonProgress.create({
        data: {
          userId: learner.id,
          lessonId: l1.id,
          status: "COMPLETED",
          completedAt: new Date(),
        },
      });

      const res = await request(app)
        .get(`/api/learning/modules?search=${uniqueSuffix}`)
        .set("Cookie", cookie);

      expect(res.status).toBe(200);
      expect(res.body.data.modules).toHaveLength(1);
      const m = res.body.data.modules[0];
      expect(m.lessonCount).toBe(2);
      expect(m.completedLessonCount).toBe(1);
    });
  });

  describe("Module Details & Syllabus (GET /api/learning/modules/:id)", () => {
    it("returns module details and only PUBLISHED lessons by ID or slug", async () => {
      const { admin } = await createAdminSession();
      const uniqueSuffix = randomUUID().slice(0, 6);

      const mod = await prisma.module.create({
        data: {
          title: `Syllabus Module ${uniqueSuffix}`,
          slug: `syllabus-${uniqueSuffix}`,
          description: "Comprehensive technical analysis syllabus.",
          status: "PUBLISHED",
          publishedAt: new Date(),
          createdById: admin.id,
          updatedById: admin.id,
        },
      });
      createdModuleIds.push(mod.id);

      // Published lesson
      await prisma.lesson.create({
        data: {
          moduleId: mod.id,
          title: "Pub Lesson",
          slug: `pub-l-${uniqueSuffix}`,
          summary: "Published syllabus lesson",
          status: "PUBLISHED",
          publishedAt: new Date(),
          orderIndex: 10,
          createdById: admin.id,
          updatedById: admin.id,
        },
      });

      // Draft lesson (must be excluded)
      await prisma.lesson.create({
        data: {
          moduleId: mod.id,
          title: "Draft Lesson",
          slug: `draft-l-${uniqueSuffix}`,
          status: "DRAFT",
          orderIndex: 20,
          createdById: admin.id,
          updatedById: admin.id,
        },
      });

      // 1. Fetch by UUID
      const resById = await request(app).get(`/api/learning/modules/${mod.id}`);
      expect(resById.status).toBe(200);
      expect(resById.body.data.module.id).toBe(mod.id);
      expect(resById.body.data.module.lessons).toHaveLength(1);
      expect(resById.body.data.module.lessons[0].title).toBe("Pub Lesson");
      expect(resById.body.data.module.totalLessons).toBe(1);

      // 2. Fetch by slug
      const resBySlug = await request(app).get(`/api/learning/modules/${mod.slug}`);
      expect(resBySlug.status).toBe(200);
      expect(resBySlug.body.data.module.id).toBe(mod.id);
    });

    it("returns 404 for a DRAFT or ARCHIVED module to prevent leakage", async () => {
      const { admin } = await createAdminSession();
      const draftMod = await prisma.module.create({
        data: {
          title: "Hidden Draft Module",
          slug: `hidden-draft-${randomUUID().slice(0, 8)}`,
          status: "DRAFT",
          createdById: admin.id,
          updatedById: admin.id,
        },
      });
      createdModuleIds.push(draftMod.id);

      const res = await request(app).get(`/api/learning/modules/${draftMod.id}`);
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe("NOT_FOUND");
    });
  });

  describe("Lesson Detail & Content Delivery (GET /api/learning/lessons/:id)", () => {
    it("requires authentication to access full lesson content", async () => {
      const res = await request(app).get(`/api/learning/lessons/${randomUUID()}`);
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe("UNAUTHENTICATED");
    });

    it("delivers ordered content blocks for an accessible published lesson", async () => {
      const { admin } = await createAdminSession();
      const { cookie } = await createLearnerSession();
      const scenario = await createTestScenario(true);

      const mod = await prisma.module.create({
        data: {
          title: "Content Mod",
          slug: `content-mod-${randomUUID().slice(0, 8)}`,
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
          title: "Full Content Lesson",
          slug: `content-les-${randomUUID().slice(0, 8)}`,
          status: "PUBLISHED",
          publishedAt: new Date(),
          createdById: admin.id,
          updatedById: admin.id,
        },
      });

      // Insert 3 blocks
      await prisma.lessonContentBlock.create({
        data: {
          lessonId: lesson.id,
          type: "MARKDOWN",
          orderIndex: 10,
          markdownContent: "# Lesson Heading",
          config: { leadParagraph: true },
        },
      });

      await prisma.lessonContentBlock.create({
        data: {
          lessonId: lesson.id,
          type: "SCENARIO",
          orderIndex: 20,
          scenarioId: scenario.id,
          config: { interactive: true, initialCandlesVisible: 3 },
        },
      });

      await prisma.lessonContentBlock.create({
        data: {
          lessonId: lesson.id,
          type: "CALLOUT",
          orderIndex: 30,
          markdownContent: "Take note of the support level.",
          config: { variant: "TIP" },
        },
      });

      const res = await request(app)
        .get(`/api/learning/lessons/${lesson.id}`)
        .set("Cookie", cookie);

      expect(res.status).toBe(200);
      expect(res.body.data.lesson.id).toBe(lesson.id);
      expect(res.body.data.lesson.module.id).toBe(mod.id);
      expect(res.body.data.lesson.contentBlocks).toHaveLength(3);

      const blocks = res.body.data.lesson.contentBlocks;
      expect(blocks[0].type).toBe("MARKDOWN");
      expect(blocks[0].orderIndex).toBe(10);
      expect(blocks[1].type).toBe("SCENARIO");
      expect(blocks[1].scenarioId).toBe(scenario.id);
      expect(blocks[2].type).toBe("CALLOUT");

      // Verify no sensitive admin data leaked
      expect(blocks[0].createdAt).toBeUndefined();
      expect(res.body.data.lesson.createdById).toBeUndefined();
    });

    it("ENFORCES INVARIANT: rejects access to a PUBLISHED lesson if its parent module is unpublished/DRAFT", async () => {
      const { admin } = await createAdminSession();
      const { cookie } = await createLearnerSession();

      const unpublishedMod = await prisma.module.create({
        data: {
          title: "Draft Parent Module",
          slug: `draft-parent-${randomUUID().slice(0, 8)}`,
          status: "DRAFT", // Unpublished!
          createdById: admin.id,
          updatedById: admin.id,
        },
      });
      createdModuleIds.push(unpublishedMod.id);

      const publishedLesson = await prisma.lesson.create({
        data: {
          moduleId: unpublishedMod.id,
          title: "Orphaned Published Lesson",
          slug: `orphaned-pub-${randomUUID().slice(0, 8)}`,
          status: "PUBLISHED", // Lesson is marked published internally
          publishedAt: new Date(),
          createdById: admin.id,
          updatedById: admin.id,
        },
      });

      const res = await request(app)
        .get(`/api/learning/lessons/${publishedLesson.id}`)
        .set("Cookie", cookie);

      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe("NOT_FOUND");
    });
  });

  describe("Learner Progress & Completion (POST /api/learning/lessons/:id/complete)", () => {
    it("marks a published lesson as completed idempotently", async () => {
      const { admin } = await createAdminSession();
      const { cookie, csrfToken, learner } = await createLearnerSession();

      const mod = await prisma.module.create({
        data: {
          title: "Completion Mod",
          slug: `comp-mod-${randomUUID().slice(0, 8)}`,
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
          title: "Lesson To Complete",
          slug: `comp-l-${randomUUID().slice(0, 8)}`,
          status: "PUBLISHED",
          publishedAt: new Date(),
          createdById: admin.id,
          updatedById: admin.id,
        },
      });

      // First completion call
      const res1 = await request(app)
        .post(`/api/learning/lessons/${lesson.id}/complete`)
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken);

      expect(res1.status).toBe(200);
      expect(res1.body.data.progress.status).toBe("COMPLETED");
      expect(res1.body.data.progress.completedAt).not.toBeNull();
      const firstCompletedAt = res1.body.data.progress.completedAt;

      // Repeated idempotent completion call
      const res2 = await request(app)
        .post(`/api/learning/lessons/${lesson.id}/complete`)
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken);

      expect(res2.status).toBe(200);
      expect(res2.body.data.progress.status).toBe("COMPLETED");
      // Original completedAt timestamp must be preserved
      expect(new Date(res2.body.data.progress.completedAt).getTime()).toBe(
        new Date(firstCompletedAt).getTime(),
      );

      // Verify DB
      const dbProgress = await prisma.lessonProgress.findUniqueOrThrow({
        where: {
          userId_lessonId: { userId: learner.id, lessonId: lesson.id },
        },
      });
      expect(dbProgress.status).toBe("COMPLETED");
    });

    it("rejects completion of a lesson whose parent module is DRAFT with 404", async () => {
      const { admin } = await createAdminSession();
      const { cookie, csrfToken } = await createLearnerSession();

      const draftMod = await prisma.module.create({
        data: {
          title: "Draft Module Invariant",
          slug: `draft-mod-inv-${randomUUID().slice(0, 8)}`,
          status: "DRAFT",
          createdById: admin.id,
          updatedById: admin.id,
        },
      });
      createdModuleIds.push(draftMod.id);

      const lesson = await prisma.lesson.create({
        data: {
          moduleId: draftMod.id,
          title: "Published Lesson in Draft Mod",
          slug: `pub-l-draft-mod-${randomUUID().slice(0, 8)}`,
          status: "PUBLISHED",
          createdById: admin.id,
          updatedById: admin.id,
        },
      });

      const res = await request(app)
        .post(`/api/learning/lessons/${lesson.id}/complete`)
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken);

      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe("NOT_FOUND");
    });

    it("preserves learner progress even when the parent module or lesson is subsequently archived", async () => {
      const { admin } = await createAdminSession();
      const { cookie, csrfToken, learner } = await createLearnerSession();

      const mod = await prisma.module.create({
        data: {
          title: "Mod To Be Archived",
          slug: `mod-arch-${randomUUID().slice(0, 8)}`,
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
          title: "Lesson Progress Retention",
          slug: `les-prog-ret-${randomUUID().slice(0, 8)}`,
          status: "PUBLISHED",
          publishedAt: new Date(),
          createdById: admin.id,
          updatedById: admin.id,
        },
      });

      // Complete lesson
      await request(app)
        .post(`/api/learning/lessons/${lesson.id}/complete`)
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken);

      // Now archive the module
      await prisma.module.update({
        where: { id: mod.id },
        data: { status: "ARCHIVED" },
      });

      // Verify the learner progress row remains intact in the database
      const progress = await prisma.lessonProgress.findUnique({
        where: {
          userId_lessonId: { userId: learner.id, lessonId: lesson.id },
        },
      });
      expect(progress).not.toBeNull();
      expect(progress?.status).toBe("COMPLETED");
    });
  });

  describe("Resume Learning (GET /api/learning/resume)", () => {
    it("returns the first incomplete published lesson across published modules", async () => {
      const { admin } = await createAdminSession();
      const { cookie, csrfToken } = await createLearnerSession();
      const uniqueSuffix = randomUUID().slice(0, 6);

      // Use a low orderIndex to make this module deterministically the first
      const mod = await prisma.module.create({
        data: {
          title: `Resume Mod ${uniqueSuffix}`,
          slug: `res-mod-${uniqueSuffix}`,
          status: "PUBLISHED",
          publishedAt: new Date(),
          orderIndex: -100,
          createdById: admin.id,
          updatedById: admin.id,
        },
      });
      createdModuleIds.push(mod.id);

      const l1 = await prisma.lesson.create({
        data: {
          moduleId: mod.id,
          title: "L1 Already Done",
          slug: `res-l1-${uniqueSuffix}`,
          status: "PUBLISHED",
          publishedAt: new Date(),
          orderIndex: 10,
          createdById: admin.id,
          updatedById: admin.id,
        },
      });

      const l2 = await prisma.lesson.create({
        data: {
          moduleId: mod.id,
          title: "L2 Next In Line",
          slug: `res-l2-${uniqueSuffix}`,
          status: "PUBLISHED",
          publishedAt: new Date(),
          orderIndex: 20,
          createdById: admin.id,
          updatedById: admin.id,
        },
      });

      // Complete l1
      await request(app)
        .post(`/api/learning/lessons/${l1.id}/complete`)
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken);

      // Request resume
      const res = await request(app)
        .get("/api/learning/resume")
        .set("Cookie", cookie);

      expect(res.status).toBe(200);
      expect(res.body.data.resume).not.toBeNull();
      // Should pick l2
      expect(res.body.data.resume.lesson.id).toBe(l2.id);
      expect(res.body.data.resume.lesson.title).toBe("L2 Next In Line");
      expect(res.body.data.resume.module.id).toBe(mod.id);
      expect(res.body.data.resume.progressStatus).toBe("NOT_STARTED");
    });
  });

  describe("Synthetic Scenario Engine (GET /api/learning/lessons/:lessonId/scenarios/:scenarioId)", () => {
    it("delivers authorized scenario data with chronological candles and interaction settings", async () => {
      const { admin } = await createAdminSession();
      const { cookie } = await createLearnerSession();
      const scenario = await createTestScenario(true);

      const mod = await prisma.module.create({
        data: {
          title: "Scenario Delivery Mod",
          slug: `scen-del-mod-${randomUUID().slice(0, 8)}`,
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
          title: "Interactive Scenario Lesson",
          slug: `scen-del-les-${randomUUID().slice(0, 8)}`,
          status: "PUBLISHED",
          publishedAt: new Date(),
          createdById: admin.id,
          updatedById: admin.id,
        },
      });

      // Link scenario through a SCENARIO block
      await prisma.lessonContentBlock.create({
        data: {
          lessonId: lesson.id,
          type: "SCENARIO",
          orderIndex: 10,
          scenarioId: scenario.id,
          config: {
            interactive: true,
            initialCandlesVisible: 3,
            showVolume: true,
            annotations: [
              {
                candleIndex: 2,
                text: "Hammer reversal confirmation",
                type: "BUY_SIGNAL",
              },
            ],
          },
        },
      });

      const res = await request(app)
        .get(`/api/learning/lessons/${lesson.id}/scenarios/${scenario.id}`)
        .set("Cookie", cookie);

      expect(res.status).toBe(200);
      expect(res.body.data.scenario).toBeDefined();

      const sc = res.body.data.scenario;
      expect(sc.metadata.id).toBe(scenario.id);
      expect(sc.metadata.name).toBe(scenario.name);
      expect(sc.metadata.totalCandles).toBe(5);

      // Verify interaction config
      expect(sc.interaction.interactive).toBe(true);
      expect(sc.interaction.initialCandlesVisible).toBe(3);
      expect(sc.interaction.showVolume).toBe(true);

      // Verify annotations
      expect(sc.annotations).toHaveLength(1);
      expect(sc.annotations[0].candleIndex).toBe(2);
      expect(sc.annotations[0].type).toBe("BUY_SIGNAL");

      // Verify chronological candles
      expect(sc.candles).toHaveLength(5);
      expect(sc.candles[0].sequenceIndex).toBe(0);
      expect(sc.candles[1].sequenceIndex).toBe(1);
      expect(sc.candles[4].sequenceIndex).toBe(4);
      expect(sc.candles[0].open).toBe(100);
    });

    it("rejects direct scenario retrieval if the scenario is NOT associated with the lesson", async () => {
      const { admin } = await createAdminSession();
      const { cookie } = await createLearnerSession();
      const unlinkedScenario = await createTestScenario(true);

      const mod = await prisma.module.create({
        data: {
          title: "Unlinked Scenario Mod",
          slug: `unlinked-scen-mod-${randomUUID().slice(0, 8)}`,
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
          title: "Lesson Without This Scenario",
          slug: `unlinked-scen-les-${randomUUID().slice(0, 8)}`,
          status: "PUBLISHED",
          publishedAt: new Date(),
          createdById: admin.id,
          updatedById: admin.id,
        },
      });

      const res = await request(app)
        .get(`/api/learning/lessons/${lesson.id}/scenarios/${unlinkedScenario.id}`)
        .set("Cookie", cookie);

      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe("NOT_FOUND");
    });

    it("rejects scenario retrieval if the parent module is DRAFT or unpublished", async () => {
      const { admin } = await createAdminSession();
      const { cookie } = await createLearnerSession();
      const scenario = await createTestScenario(true);

      const draftMod = await prisma.module.create({
        data: {
          title: "Draft Mod Scenario Block",
          slug: `draft-scen-mod-${randomUUID().slice(0, 8)}`,
          status: "DRAFT", // Unpublished parent
          createdById: admin.id,
          updatedById: admin.id,
        },
      });
      createdModuleIds.push(draftMod.id);

      const lesson = await prisma.lesson.create({
        data: {
          moduleId: draftMod.id,
          title: "Pub Lesson in Draft Parent",
          slug: `pub-l-draft-parent-${randomUUID().slice(0, 8)}`,
          status: "PUBLISHED",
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
        .get(`/api/learning/lessons/${lesson.id}/scenarios/${scenario.id}`)
        .set("Cookie", cookie);

      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe("NOT_FOUND");
    });
  });
});
