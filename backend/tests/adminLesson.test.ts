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

async function createTestModule(
  adminId: string,
  overrides: { title?: string; status?: "DRAFT" | "PUBLISHED" | "ARCHIVED" } = {},
) {
  const mod = await prisma.module.create({
    data: {
      title: overrides.title ?? `Test Module ${randomUUID().slice(0, 8)}`,
      slug: `mod-${randomUUID().slice(0, 8)}`,
      status: overrides.status ?? "DRAFT",
      publishedAt: overrides.status === "PUBLISHED" ? new Date() : null,
      createdById: adminId,
      updatedById: adminId,
    },
  });
  createdModuleIds.push(mod.id);
  return mod;
}

async function createTestScenario(hasCandles = true) {
  const scenario = await prisma.marketScenario.create({
    data: {
      name: `Test Scenario ${randomUUID().slice(0, 8)}`,
      description: "A test market scenario with candles",
      scenarioType: "BREAKOUT",
      difficulty: "BEGINNER",
      generationType: "ADMIN_CREATED",
      timeframe: "1D",
    },
  });
  createdScenarioIds.push(scenario.id);

  if (hasCandles) {
    await prisma.scenarioCandle.create({
      data: {
        scenarioId: scenario.id,
        sequenceIndex: 0,
        timestamp: new Date("2026-01-01T00:00:00Z"),
        open: 100,
        high: 105,
        low: 98,
        close: 104,
        volume: 10000,
      },
    });
  }

  return scenario;
}

describe("Admin Lesson & Content Block Management API", () => {
  describe("Authentication & Authorization Gates", () => {
    it("rejects unauthenticated requests to lesson routes with 401", async () => {
      const res = await request(app).get(`/api/admin/lessons/${randomUUID()}`);
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe("UNAUTHENTICATED");
    });

    it("rejects unauthenticated requests to module-scoped lesson routes with 401", async () => {
      const res = await request(app).get(`/api/admin/modules/${randomUUID()}/lessons`);
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe("UNAUTHENTICATED");
    });

    it("rejects non-admin (learner) requests with 403", async () => {
      const { cookie } = await createLearnerSession();
      const res = await request(app)
        .get(`/api/admin/lessons/${randomUUID()}`)
        .set("Cookie", cookie);

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe("FORBIDDEN");
    });

    it("rejects mutating requests without CSRF token with 403", async () => {
      const { cookie, admin } = await createAdminSession();
      const mod = await createTestModule(admin.id);

      const res = await request(app)
        .post(`/api/admin/modules/${mod.id}/lessons`)
        .set("Cookie", cookie)
        .send({ title: "No CSRF Lesson" });

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe("CSRF_TOKEN_INVALID");
    });
  });

  describe("Lesson CRUD & Ordering", () => {
    it("creates a lesson in DRAFT status with auto-generated slug and orderIndex", async () => {
      const { cookie, csrfToken, admin } = await createAdminSession();
      const mod = await createTestModule(admin.id);

      const res = await request(app)
        .post(`/api/admin/modules/${mod.id}/lessons`)
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken)
        .send({
          title: "Introduction to Moving Averages",
          summary: "Learn simple and exponential moving averages.",
          durationMinutes: 15,
        });

      expect(res.status).toBe(201);
      expect(res.body.data.lesson).toBeDefined();
      const lesson = res.body.data.lesson;

      expect(lesson.title).toBe("Introduction to Moving Averages");
      expect(lesson.slug).toBe("introduction-to-moving-averages");
      expect(lesson.summary).toBe("Learn simple and exponential moving averages.");
      expect(lesson.durationMinutes).toBe(15);
      expect(lesson.status).toBe("DRAFT");
      expect(lesson.orderIndex).toBe(100);
      expect(lesson.createdById).toBe(admin.id);
      expect(lesson.publishedAt).toBeNull();
    });

    it("creates a lesson with explicit custom slug and orderIndex", async () => {
      const { cookie, csrfToken, admin } = await createAdminSession();
      const mod = await createTestModule(admin.id);

      const customSlug = `custom-lesson-${randomUUID().slice(0, 8)}`;
      const res = await request(app)
        .post(`/api/admin/modules/${mod.id}/lessons`)
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken)
        .send({
          title: "Explicit Lesson",
          slug: customSlug,
          orderIndex: 350,
        });

      expect(res.status).toBe(201);
      expect(res.body.data.lesson.slug).toBe(customSlug);
      expect(res.body.data.lesson.orderIndex).toBe(350);
    });

    it("automatically resolves slug collisions within the same module", async () => {
      const { cookie, csrfToken, admin } = await createAdminSession();
      const mod = await createTestModule(admin.id);

      const title = `Duplicate Lesson Title ${randomUUID().slice(0, 6)}`;

      const res1 = await request(app)
        .post(`/api/admin/modules/${mod.id}/lessons`)
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken)
        .send({ title });

      expect(res1.status).toBe(201);

      const res2 = await request(app)
        .post(`/api/admin/modules/${mod.id}/lessons`)
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken)
        .send({ title });

      expect(res2.status).toBe(201);

      expect(res1.body.data.lesson.slug).not.toBe(res2.body.data.lesson.slug);
      expect(res2.body.data.lesson.slug).toBe(`${res1.body.data.lesson.slug}-2`);
    });

    it("allows the same slug in two distinct modules", async () => {
      const { cookie, csrfToken, admin } = await createAdminSession();
      const mod1 = await createTestModule(admin.id);
      const mod2 = await createTestModule(admin.id);

      const sharedSlug = `shared-slug-${randomUUID().slice(0, 8)}`;

      const res1 = await request(app)
        .post(`/api/admin/modules/${mod1.id}/lessons`)
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken)
        .send({ title: "Lesson In Mod 1", slug: sharedSlug });

      expect(res1.status).toBe(201);

      const res2 = await request(app)
        .post(`/api/admin/modules/${mod2.id}/lessons`)
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken)
        .send({ title: "Lesson In Mod 2", slug: sharedSlug });

      expect(res2.status).toBe(201);
      expect(res1.body.data.lesson.slug).toBe(sharedSlug);
      expect(res2.body.data.lesson.slug).toBe(sharedSlug);
    });

    it("rejects duplicate explicit slug in the same module with 409", async () => {
      const { cookie, csrfToken, admin } = await createAdminSession();
      const mod = await createTestModule(admin.id);
      const slug = `fixed-lesson-slug-${randomUUID().slice(0, 8)}`;

      const res1 = await request(app)
        .post(`/api/admin/modules/${mod.id}/lessons`)
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken)
        .send({ title: "Lesson 1", slug });

      expect(res1.status).toBe(201);

      const res2 = await request(app)
        .post(`/api/admin/modules/${mod.id}/lessons`)
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken)
        .send({ title: "Lesson 2", slug });

      expect(res2.status).toBe(409);
      expect(res2.body.error.code).toBe("CONFLICT");
      expect(res2.body.error.message).toContain("slug");
    });

    it("lists lessons within a module with pagination, search, and counts", async () => {
      const { cookie, csrfToken, admin } = await createAdminSession();
      const mod = await createTestModule(admin.id);

      await request(app)
        .post(`/api/admin/modules/${mod.id}/lessons`)
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken)
        .send({ title: "Alpha Lesson" });

      await request(app)
        .post(`/api/admin/modules/${mod.id}/lessons`)
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken)
        .send({ title: "Beta Lesson" });

      const listRes = await request(app)
        .get(`/api/admin/modules/${mod.id}/lessons?limit=10`)
        .set("Cookie", cookie);

      expect(listRes.status).toBe(200);
      expect(listRes.body.data.lessons).toBeInstanceOf(Array);
      expect(listRes.body.data.lessons.length).toBe(2);
      expect(listRes.body.data.pagination.total).toBe(2);
    });

    it("retrieves full lesson details including creator and content blocks", async () => {
      const { cookie, csrfToken, admin } = await createAdminSession();
      const mod = await createTestModule(admin.id);

      const createRes = await request(app)
        .post(`/api/admin/modules/${mod.id}/lessons`)
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken)
        .send({ title: "Detailed Lesson" });

      const lessonId = createRes.body.data.lesson.id;

      const getRes = await request(app)
        .get(`/api/admin/lessons/${lessonId}`)
        .set("Cookie", cookie);

      expect(getRes.status).toBe(200);
      expect(getRes.body.data.lesson.id).toBe(lessonId);
      expect(getRes.body.data.lesson.module.id).toBe(mod.id);
      expect(getRes.body.data.lesson.createdBy.id).toBe(admin.id);
      expect(getRes.body.data.lesson.contentBlocks).toEqual([]);
    });

    it("updates lesson metadata successfully", async () => {
      const { cookie, csrfToken, admin } = await createAdminSession();
      const mod = await createTestModule(admin.id);

      const createRes = await request(app)
        .post(`/api/admin/modules/${mod.id}/lessons`)
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken)
        .send({ title: "Draft To Update" });

      const lessonId = createRes.body.data.lesson.id;

      const patchRes = await request(app)
        .patch(`/api/admin/lessons/${lessonId}`)
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken)
        .send({
          title: "Updated Title",
          slug: "updated-title-slug",
          summary: "New summary.",
          durationMinutes: 25,
          orderIndex: 50,
        });

      expect(patchRes.status).toBe(200);
      expect(patchRes.body.data.lesson.title).toBe("Updated Title");
      expect(patchRes.body.data.lesson.slug).toBe("updated-title-slug");
      expect(patchRes.body.data.lesson.summary).toBe("New summary.");
      expect(patchRes.body.data.lesson.durationMinutes).toBe(25);
      expect(patchRes.body.data.lesson.orderIndex).toBe(50);
    });

    it("enforces unpublish-before-edit: rejects metadata updates to PUBLISHED lessons with 409", async () => {
      const { cookie, csrfToken, admin } = await createAdminSession();
      const mod = await createTestModule(admin.id);

      const lesson = await prisma.lesson.create({
        data: {
          moduleId: mod.id,
          title: "Published Lesson",
          slug: `pub-les-${randomUUID().slice(0, 8)}`,
          status: "PUBLISHED",
          publishedAt: new Date(),
          createdById: admin.id,
          updatedById: admin.id,
        },
      });

      const res = await request(app)
        .patch(`/api/admin/lessons/${lesson.id}`)
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken)
        .send({ title: "Illegal Edit Title" });

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe("CONFLICT");
      expect(res.body.error.message).toContain("Unpublish to draft before editing");
    });

    it("deletes an empty draft lesson successfully", async () => {
      const { cookie, csrfToken, admin } = await createAdminSession();
      const mod = await createTestModule(admin.id);

      const createRes = await request(app)
        .post(`/api/admin/modules/${mod.id}/lessons`)
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken)
        .send({ title: "Lesson To Delete" });

      const lessonId = createRes.body.data.lesson.id;

      const delRes = await request(app)
        .delete(`/api/admin/lessons/${lessonId}`)
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken);

      expect(delRes.status).toBe(200);
      expect(delRes.body.data.id).toBe(lessonId);

      const exists = await prisma.lesson.findUnique({ where: { id: lessonId } });
      expect(exists).toBeNull();
    });

    it("rejects deletion of a PUBLISHED lesson with 409", async () => {
      const { cookie, csrfToken, admin } = await createAdminSession();
      const mod = await createTestModule(admin.id);

      const lesson = await prisma.lesson.create({
        data: {
          moduleId: mod.id,
          title: "Published Lesson Delete Blocked",
          slug: `pub-block-${randomUUID().slice(0, 8)}`,
          status: "PUBLISHED",
          createdById: admin.id,
          updatedById: admin.id,
        },
      });

      const res = await request(app)
        .delete(`/api/admin/lessons/${lesson.id}`)
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken);

      expect(res.status).toBe(409);
      expect(res.body.error.message).toContain("Cannot delete a published lesson");
    });

    it("rejects deletion of a lesson with learner progress with 409", async () => {
      const { cookie, csrfToken, admin } = await createAdminSession();
      const { learner } = await createLearnerSession();
      const mod = await createTestModule(admin.id);

      const lesson = await prisma.lesson.create({
        data: {
          moduleId: mod.id,
          title: "Lesson With Progress",
          slug: `progress-block-${randomUUID().slice(0, 8)}`,
          status: "DRAFT",
          createdById: admin.id,
          updatedById: admin.id,
        },
      });

      await prisma.lessonProgress.create({
        data: {
          userId: learner.id,
          lessonId: lesson.id,
          status: "IN_PROGRESS",
        },
      });

      const res = await request(app)
        .delete(`/api/admin/lessons/${lesson.id}`)
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken);

      expect(res.status).toBe(409);
      expect(res.body.error.message).toContain("learner progress records exist");
    });
  });

  describe("Content Block Operations (All 6 Types & Validation)", () => {
    it("adds a MARKDOWN block to a lesson", async () => {
      const { cookie, csrfToken, admin } = await createAdminSession();
      const mod = await createTestModule(admin.id);

      const lesson = await prisma.lesson.create({
        data: {
          moduleId: mod.id,
          title: "Markdown Test Lesson",
          slug: `md-test-${randomUUID().slice(0, 8)}`,
          status: "DRAFT",
          createdById: admin.id,
          updatedById: admin.id,
        },
      });

      const res = await request(app)
        .post(`/api/admin/lessons/${lesson.id}/blocks`)
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken)
        .send({
          block: {
            type: "MARKDOWN",
            orderIndex: 10,
            markdownContent: "## Introduction to Japanese Candlesticks",
            config: { leadParagraph: true },
          },
        });

      expect(res.status).toBe(201);
      expect(res.body.data.block.type).toBe("MARKDOWN");
      expect(res.body.data.block.markdownContent).toBe("## Introduction to Japanese Candlesticks");
      expect(res.body.data.block.config).toEqual({ leadParagraph: true });
    });

    it("adds an IMAGE block with HTTPS URL and altText", async () => {
      const { cookie, csrfToken, admin } = await createAdminSession();
      const mod = await createTestModule(admin.id);

      const lesson = await prisma.lesson.create({
        data: {
          moduleId: mod.id,
          title: "Image Test Lesson",
          slug: `img-test-${randomUUID().slice(0, 8)}`,
          status: "DRAFT",
          createdById: admin.id,
          updatedById: admin.id,
        },
      });

      const res = await request(app)
        .post(`/api/admin/lessons/${lesson.id}/blocks`)
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken)
        .send({
          block: {
            type: "IMAGE",
            orderIndex: 20,
            config: {
              url: "https://example.com/candlestick-chart.png",
              altText: "Bullish hammer pattern",
              caption: "A classic hammer at support.",
              aspectRatio: "16:9",
            },
          },
        });

      expect(res.status).toBe(201);
      expect(res.body.data.block.type).toBe("IMAGE");
      expect(res.body.data.block.config.url).toBe("https://example.com/candlestick-chart.png");
    });

    it("rejects non-HTTPS image URLs with 400 validation error", async () => {
      const { cookie, csrfToken, admin } = await createAdminSession();
      const mod = await createTestModule(admin.id);

      const lesson = await prisma.lesson.create({
        data: {
          moduleId: mod.id,
          title: "HTTP Test Lesson",
          slug: `http-test-${randomUUID().slice(0, 8)}`,
          status: "DRAFT",
          createdById: admin.id,
          updatedById: admin.id,
        },
      });

      const res = await request(app)
        .post(`/api/admin/lessons/${lesson.id}/blocks`)
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken)
        .send({
          block: {
            type: "IMAGE",
            orderIndex: 20,
            config: {
              url: "http://insecure.com/chart.png",
              altText: "Insecure image",
            },
          },
        });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
      expect(JSON.stringify(res.body.error)).toContain("HTTPS URL");
    });

    it("adds a VIDEO block with valid YouTube embed URL", async () => {
      const { cookie, csrfToken, admin } = await createAdminSession();
      const mod = await createTestModule(admin.id);

      const lesson = await prisma.lesson.create({
        data: {
          moduleId: mod.id,
          title: "Video Test Lesson",
          slug: `video-test-${randomUUID().slice(0, 8)}`,
          status: "DRAFT",
          createdById: admin.id,
          updatedById: admin.id,
        },
      });

      const res = await request(app)
        .post(`/api/admin/lessons/${lesson.id}/blocks`)
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken)
        .send({
          block: {
            type: "VIDEO",
            orderIndex: 30,
            config: {
              provider: "YOUTUBE",
              embedUrl: "https://www.youtube.com/embed/dQw4w9WgXcQ",
              title: "Technical Analysis Video",
              durationSeconds: 212,
            },
          },
        });

      expect(res.status).toBe(201);
      expect(res.body.data.block.type).toBe("VIDEO");
      expect(res.body.data.block.config.provider).toBe("YOUTUBE");
    });

    it("adds a CALLOUT block with valid variant", async () => {
      const { cookie, csrfToken, admin } = await createAdminSession();
      const mod = await createTestModule(admin.id);

      const lesson = await prisma.lesson.create({
        data: {
          moduleId: mod.id,
          title: "Callout Test Lesson",
          slug: `callout-test-${randomUUID().slice(0, 8)}`,
          status: "DRAFT",
          createdById: admin.id,
          updatedById: admin.id,
        },
      });

      const res = await request(app)
        .post(`/api/admin/lessons/${lesson.id}/blocks`)
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken)
        .send({
          block: {
            type: "CALLOUT",
            orderIndex: 40,
            markdownContent: "Always use stop-losses to protect your capital.",
            config: {
              variant: "WARNING",
              title: "Risk Warning",
            },
          },
        });

      expect(res.status).toBe(201);
      expect(res.body.data.block.type).toBe("CALLOUT");
      expect(res.body.data.block.config.variant).toBe("WARNING");
    });

    it("adds a CODE block with language configuration", async () => {
      const { cookie, csrfToken, admin } = await createAdminSession();
      const mod = await createTestModule(admin.id);

      const lesson = await prisma.lesson.create({
        data: {
          moduleId: mod.id,
          title: "Code Test Lesson",
          slug: `code-test-${randomUUID().slice(0, 8)}`,
          status: "DRAFT",
          createdById: admin.id,
          updatedById: admin.id,
        },
      });

      const res = await request(app)
        .post(`/api/admin/lessons/${lesson.id}/blocks`)
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken)
        .send({
          block: {
            type: "CODE",
            orderIndex: 50,
            markdownContent: "const rsi = calculateRSI(prices, 14);",
            config: {
              language: "typescript",
              showLineNumbers: true,
              highlightLines: [1],
            },
          },
        });

      expect(res.status).toBe(201);
      expect(res.body.data.block.type).toBe("CODE");
      expect(res.body.data.block.config.language).toBe("typescript");
    });

    it("rejects unknown fields in block payload with 400", async () => {
      const { cookie, csrfToken, admin } = await createAdminSession();
      const mod = await createTestModule(admin.id);

      const lesson = await prisma.lesson.create({
        data: {
          moduleId: mod.id,
          title: "Unknown Field Lesson",
          slug: `unknown-fld-${randomUUID().slice(0, 8)}`,
          status: "DRAFT",
          createdById: admin.id,
          updatedById: admin.id,
        },
      });

      const res = await request(app)
        .post(`/api/admin/lessons/${lesson.id}/blocks`)
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken)
        .send({
          block: {
            type: "MARKDOWN",
            orderIndex: 10,
            markdownContent: "Valid markdown",
            unknownField: "Malicious injection",
          },
        });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
      expect(JSON.stringify(res.body.error)).toContain("unknownField");
    });

    it("updates an individual block successfully", async () => {
      const { cookie, csrfToken, admin } = await createAdminSession();
      const mod = await createTestModule(admin.id);

      const lesson = await prisma.lesson.create({
        data: {
          moduleId: mod.id,
          title: "Block Update Lesson",
          slug: `blk-upd-${randomUUID().slice(0, 8)}`,
          status: "DRAFT",
          createdById: admin.id,
          updatedById: admin.id,
        },
      });

      const block = await prisma.lessonContentBlock.create({
        data: {
          lessonId: lesson.id,
          type: "MARKDOWN",
          orderIndex: 10,
          markdownContent: "Original Content",
        },
      });

      const res = await request(app)
        .put(`/api/admin/lessons/${lesson.id}/blocks/${block.id}`)
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken)
        .send({
          block: {
            type: "MARKDOWN",
            orderIndex: 15,
            markdownContent: "Updated Content Block Text",
          },
        });

      expect(res.status).toBe(200);
      expect(res.body.data.block.markdownContent).toBe("Updated Content Block Text");
      expect(res.body.data.block.orderIndex).toBe(15);
    });

    it("deletes a single content block successfully", async () => {
      const { cookie, csrfToken, admin } = await createAdminSession();
      const mod = await createTestModule(admin.id);

      const lesson = await prisma.lesson.create({
        data: {
          moduleId: mod.id,
          title: "Block Del Lesson",
          slug: `blk-del-${randomUUID().slice(0, 8)}`,
          status: "DRAFT",
          createdById: admin.id,
          updatedById: admin.id,
        },
      });

      const block = await prisma.lessonContentBlock.create({
        data: {
          lessonId: lesson.id,
          type: "MARKDOWN",
          orderIndex: 10,
          markdownContent: "Block To Delete",
        },
      });

      const res = await request(app)
        .delete(`/api/admin/lessons/${lesson.id}/blocks/${block.id}`)
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken);

      expect(res.status).toBe(200);
      expect(res.body.data.id).toBe(block.id);

      const exists = await prisma.lessonContentBlock.findUnique({ where: { id: block.id } });
      expect(exists).toBeNull();
    });

    it("rejects modifying blocks on a PUBLISHED lesson with 409", async () => {
      const { cookie, csrfToken, admin } = await createAdminSession();
      const mod = await createTestModule(admin.id);

      const lesson = await prisma.lesson.create({
        data: {
          moduleId: mod.id,
          title: "Published Lesson Block Mod",
          slug: `pub-blk-mod-${randomUUID().slice(0, 8)}`,
          status: "PUBLISHED",
          createdById: admin.id,
          updatedById: admin.id,
        },
      });

      const res = await request(app)
        .post(`/api/admin/lessons/${lesson.id}/blocks`)
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken)
        .send({
          block: {
            type: "MARKDOWN",
            orderIndex: 10,
            markdownContent: "Should fail on published",
          },
        });

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe("CONFLICT");
      expect(res.body.error.message).toContain("Unpublish to draft before modifying content blocks");
    });
  });

  describe("Scenario Content Blocks & LessonScenario Synchronization", () => {
    it("adds a SCENARIO block and synchronizes LessonScenario link", async () => {
      const { cookie, csrfToken, admin } = await createAdminSession();
      const mod = await createTestModule(admin.id);
      const scenario = await createTestScenario(true);

      const lesson = await prisma.lesson.create({
        data: {
          moduleId: mod.id,
          title: "Scenario Block Lesson",
          slug: `scen-blk-les-${randomUUID().slice(0, 8)}`,
          status: "DRAFT",
          createdById: admin.id,
          updatedById: admin.id,
        },
      });

      const res = await request(app)
        .post(`/api/admin/lessons/${lesson.id}/blocks`)
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken)
        .send({
          block: {
            type: "SCENARIO",
            orderIndex: 10,
            scenarioId: scenario.id,
            config: {
              interactive: true,
              initialCandlesVisible: 10,
              showVolume: true,
            },
          },
        });

      expect(res.status).toBe(201);
      expect(res.body.data.block.type).toBe("SCENARIO");
      expect(res.body.data.block.scenarioId).toBe(scenario.id);

      // Verify LessonScenario was synchronized
      const link = await prisma.lessonScenario.findUnique({
        where: {
          lessonId_scenarioId: {
            lessonId: lesson.id,
            scenarioId: scenario.id,
          },
        },
      });
      expect(link).not.toBeNull();
      expect(link?.displayOrder).toBe(10);
    });

    it("rejects SCENARIO block referencing non-existent scenario with 404", async () => {
      const { cookie, csrfToken, admin } = await createAdminSession();
      const mod = await createTestModule(admin.id);

      const lesson = await prisma.lesson.create({
        data: {
          moduleId: mod.id,
          title: "Missing Scen Lesson",
          slug: `missing-scen-${randomUUID().slice(0, 8)}`,
          status: "DRAFT",
          createdById: admin.id,
          updatedById: admin.id,
        },
      });

      const res = await request(app)
        .post(`/api/admin/lessons/${lesson.id}/blocks`)
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken)
        .send({
          block: {
            type: "SCENARIO",
            orderIndex: 10,
            scenarioId: randomUUID(),
            config: {
              interactive: true,
              initialCandlesVisible: 10,
            },
          },
        });

      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe("NOT_FOUND");
    });

    it("rejects SCENARIO block referencing scenario with 0 candles with 409", async () => {
      const { cookie, csrfToken, admin } = await createAdminSession();
      const mod = await createTestModule(admin.id);
      const emptyScenario = await createTestScenario(false);

      const lesson = await prisma.lesson.create({
        data: {
          moduleId: mod.id,
          title: "Empty Scen Block Lesson",
          slug: `empty-scen-blk-${randomUUID().slice(0, 8)}`,
          status: "DRAFT",
          createdById: admin.id,
          updatedById: admin.id,
        },
      });

      const res = await request(app)
        .post(`/api/admin/lessons/${lesson.id}/blocks`)
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken)
        .send({
          block: {
            type: "SCENARIO",
            orderIndex: 10,
            scenarioId: emptyScenario.id,
            config: {
              interactive: true,
              initialCandlesVisible: 10,
            },
          },
        });

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe("CONFLICT");
      expect(res.body.error.message).toContain("must contain at least one candle");
    });

    it("removes LessonScenario link when the last scenario block is deleted", async () => {
      const { cookie, csrfToken, admin } = await createAdminSession();
      const mod = await createTestModule(admin.id);
      const scenario = await createTestScenario(true);

      const lesson = await prisma.lesson.create({
        data: {
          moduleId: mod.id,
          title: "Del Scen Block Lesson",
          slug: `del-scen-blk-${randomUUID().slice(0, 8)}`,
          status: "DRAFT",
          createdById: admin.id,
          updatedById: admin.id,
        },
      });

      const addRes = await request(app)
        .post(`/api/admin/lessons/${lesson.id}/blocks`)
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken)
        .send({
          block: {
            type: "SCENARIO",
            orderIndex: 10,
            scenarioId: scenario.id,
            config: { interactive: true, initialCandlesVisible: 10 },
          },
        });

      const blockId = addRes.body.data.block.id;

      // Delete the block
      const delRes = await request(app)
        .delete(`/api/admin/lessons/${lesson.id}/blocks/${blockId}`)
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken);

      expect(delRes.status).toBe(200);

      // Verify LessonScenario was removed
      const link = await prisma.lessonScenario.findUnique({
        where: {
          lessonId_scenarioId: {
            lessonId: lesson.id,
            scenarioId: scenario.id,
          },
        },
      });
      expect(link).toBeNull();
    });
  });

  describe("Batch Content Block Replacement (PUT /lessons/:id/blocks)", () => {
    it("atomically replaces the entire block sequence", async () => {
      const { cookie, csrfToken, admin } = await createAdminSession();
      const mod = await createTestModule(admin.id);
      const scenario = await createTestScenario(true);

      const lesson = await prisma.lesson.create({
        data: {
          moduleId: mod.id,
          title: "Batch Replace Lesson",
          slug: `batch-rep-${randomUUID().slice(0, 8)}`,
          status: "DRAFT",
          createdById: admin.id,
          updatedById: admin.id,
        },
      });

      // Existing initial block
      await prisma.lessonContentBlock.create({
        data: {
          lessonId: lesson.id,
          type: "MARKDOWN",
          orderIndex: 5,
          markdownContent: "Old Markdown Block",
        },
      });

      // Replace with 3 new blocks
      const res = await request(app)
        .put(`/api/admin/lessons/${lesson.id}/blocks`)
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken)
        .send({
          blocks: [
            {
              type: "MARKDOWN",
              orderIndex: 10,
              markdownContent: "# New Intro",
            },
            {
              type: "SCENARIO",
              orderIndex: 20,
              scenarioId: scenario.id,
              config: { interactive: true, initialCandlesVisible: 5 },
            },
            {
              type: "CALLOUT",
              orderIndex: 30,
              markdownContent: "Notice the volume spike.",
              config: { variant: "TIP" },
            },
          ],
        });

      expect(res.status).toBe(200);
      expect(res.body.data.blocks).toHaveLength(3);

      // Verify DB state
      const dbBlocks = await prisma.lessonContentBlock.findMany({
        where: { lessonId: lesson.id },
        orderBy: { orderIndex: "asc" },
      });
      expect(dbBlocks).toHaveLength(3);
      expect(dbBlocks[0].markdownContent).toBe("# New Intro");
      expect(dbBlocks[1].type).toBe("SCENARIO");
      expect(dbBlocks[2].type).toBe("CALLOUT");

      // Verify scenario link exists
      const link = await prisma.lessonScenario.findUnique({
        where: {
          lessonId_scenarioId: {
            lessonId: lesson.id,
            scenarioId: scenario.id,
          },
        },
      });
      expect(link).not.toBeNull();
    });

    it("atomically rolls back if any block in the batch is invalid or missing a scenario", async () => {
      const { cookie, csrfToken, admin } = await createAdminSession();
      const mod = await createTestModule(admin.id);

      const lesson = await prisma.lesson.create({
        data: {
          moduleId: mod.id,
          title: "Rollback Test Lesson",
          slug: `rollback-test-${randomUUID().slice(0, 8)}`,
          status: "DRAFT",
          createdById: admin.id,
          updatedById: admin.id,
        },
      });

      // Initial block
      const initialBlock = await prisma.lessonContentBlock.create({
        data: {
          lessonId: lesson.id,
          type: "MARKDOWN",
          orderIndex: 10,
          markdownContent: "Preserved Block On Error",
        },
      });

      const res = await request(app)
        .put(`/api/admin/lessons/${lesson.id}/blocks`)
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken)
        .send({
          blocks: [
            {
              type: "MARKDOWN",
              orderIndex: 10,
              markdownContent: "Valid New Markdown",
            },
            {
              type: "SCENARIO",
              orderIndex: 20,
              scenarioId: randomUUID(), // non-existent scenario
              config: { interactive: true, initialCandlesVisible: 5 },
            },
          ],
        });

      expect(res.status).toBe(404);

      // Verify initial block was preserved untouched
      const dbBlocks = await prisma.lessonContentBlock.findMany({
        where: { lessonId: lesson.id },
      });
      expect(dbBlocks).toHaveLength(1);
      expect(dbBlocks[0].id).toBe(initialBlock.id);
      expect(dbBlocks[0].markdownContent).toBe("Preserved Block On Error");
    });
  });

  describe("Lesson Lifecycle Gates (Publishing, Unpublishing, Archiving)", () => {
    it("rejects publishing when parent module is DRAFT with 409", async () => {
      const { cookie, csrfToken, admin } = await createAdminSession();
      const draftMod = await createTestModule(admin.id, { status: "DRAFT" });

      const lesson = await prisma.lesson.create({
        data: {
          moduleId: draftMod.id,
          title: "Lesson In Draft Mod",
          slug: `les-draft-mod-${randomUUID().slice(0, 8)}`,
          status: "DRAFT",
          createdById: admin.id,
          updatedById: admin.id,
        },
      });

      await prisma.lessonContentBlock.create({
        data: {
          lessonId: lesson.id,
          type: "MARKDOWN",
          orderIndex: 10,
          markdownContent: "Has block",
        },
      });

      const res = await request(app)
        .post(`/api/admin/lessons/${lesson.id}/publish`)
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken);

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe("CONFLICT");
      expect(res.body.error.message).toContain("parent module is not published");
    });

    it("rejects publishing a lesson with 0 content blocks with 409", async () => {
      const { cookie, csrfToken, admin } = await createAdminSession();
      const pubMod = await createTestModule(admin.id, { status: "PUBLISHED" });

      const lesson = await prisma.lesson.create({
        data: {
          moduleId: pubMod.id,
          title: "Empty Lesson",
          slug: `empty-les-pub-${randomUUID().slice(0, 8)}`,
          status: "DRAFT",
          createdById: admin.id,
          updatedById: admin.id,
        },
      });

      const res = await request(app)
        .post(`/api/admin/lessons/${lesson.id}/publish`)
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken);

      expect(res.status).toBe(409);
      expect(res.body.error.message).toContain("must contain at least one content block");
    });

    it("publishes a valid lesson when parent module is PUBLISHED", async () => {
      const { cookie, csrfToken, admin } = await createAdminSession();
      const pubMod = await createTestModule(admin.id, { status: "PUBLISHED" });

      const lesson = await prisma.lesson.create({
        data: {
          moduleId: pubMod.id,
          title: "Valid Lesson To Publish",
          slug: `valid-pub-${randomUUID().slice(0, 8)}`,
          status: "DRAFT",
          createdById: admin.id,
          updatedById: admin.id,
        },
      });

      await prisma.lessonContentBlock.create({
        data: {
          lessonId: lesson.id,
          type: "MARKDOWN",
          orderIndex: 10,
          markdownContent: "Valid block text.",
        },
      });

      const res = await request(app)
        .post(`/api/admin/lessons/${lesson.id}/publish`)
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken);

      expect(res.status).toBe(200);
      expect(res.body.data.lesson.status).toBe("PUBLISHED");
      expect(res.body.data.lesson.publishedAt).not.toBeNull();

      const dbLesson = await prisma.lesson.findUniqueOrThrow({ where: { id: lesson.id } });
      expect(dbLesson.status).toBe("PUBLISHED");
    });

    it("unpublishes a lesson back to DRAFT while preserving learner progress", async () => {
      const { cookie, csrfToken, admin } = await createAdminSession();
      const { learner } = await createLearnerSession();
      const pubMod = await createTestModule(admin.id, { status: "PUBLISHED" });

      const lesson = await prisma.lesson.create({
        data: {
          moduleId: pubMod.id,
          title: "Lesson To Unpublish",
          slug: `unpub-les-${randomUUID().slice(0, 8)}`,
          status: "PUBLISHED",
          publishedAt: new Date(),
          createdById: admin.id,
          updatedById: admin.id,
        },
      });

      await prisma.lessonProgress.create({
        data: {
          userId: learner.id,
          lessonId: lesson.id,
          status: "COMPLETED",
          completedAt: new Date(),
        },
      });

      const res = await request(app)
        .post(`/api/admin/lessons/${lesson.id}/unpublish`)
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken);

      expect(res.status).toBe(200);
      expect(res.body.data.lesson.status).toBe("DRAFT");

      // Verify learner progress is preserved
      const prog = await prisma.lessonProgress.findUniqueOrThrow({
        where: {
          userId_lessonId: { userId: learner.id, lessonId: lesson.id },
        },
      });
      expect(prog.status).toBe("COMPLETED");
    });

    it("archives a lesson while preserving learner progress", async () => {
      const { cookie, csrfToken, admin } = await createAdminSession();
      const { learner } = await createLearnerSession();
      const pubMod = await createTestModule(admin.id, { status: "PUBLISHED" });

      const lesson = await prisma.lesson.create({
        data: {
          moduleId: pubMod.id,
          title: "Lesson To Archive",
          slug: `arch-les-${randomUUID().slice(0, 8)}`,
          status: "PUBLISHED",
          publishedAt: new Date(),
          createdById: admin.id,
          updatedById: admin.id,
        },
      });

      await prisma.lessonProgress.create({
        data: {
          userId: learner.id,
          lessonId: lesson.id,
          status: "IN_PROGRESS",
        },
      });

      const res = await request(app)
        .post(`/api/admin/lessons/${lesson.id}/archive`)
        .set("Cookie", cookie)
        .set("X-CSRF-Token", csrfToken);

      expect(res.status).toBe(200);
      expect(res.body.data.lesson.status).toBe("ARCHIVED");

      // Verify learner progress is preserved
      const prog = await prisma.lessonProgress.findUniqueOrThrow({
        where: {
          userId_lessonId: { userId: learner.id, lessonId: lesson.id },
        },
      });
      expect(prog.status).toBe("IN_PROGRESS");
    });
  });
});
