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

describe("M3 Admin Quiz & Question Management (/api/admin/quizzes)", () => {
  let adminUser: CreatedUser;
  let normalUser: CreatedUser;
  let adminCookie: string;
  let adminCsrf: string;
  let userCookie: string;
  let userCsrf: string;

  let moduleId: string;
  let publishedLessonId: string;
  let draftLessonId: string;
  let scenarioId: string;

  beforeAll(async () => {
    adminUser = trackUser(await createUserDirect({ role: "ADMIN" }));
    normalUser = trackUser(await createUserDirect({ role: "USER" }));

    const adminLogin = await request(app).post("/api/auth/login").send({
      identifier: adminUser.email,
      password: adminUser.password,
    });
    adminCookie = sessionCookie(adminLogin);
    adminCsrf = adminLogin.body.data.csrfToken;

    const userLogin = await request(app).post("/api/auth/login").send({
      identifier: normalUser.email,
      password: normalUser.password,
    });
    userCookie = sessionCookie(userLogin);
    userCsrf = userLogin.body.data.csrfToken;

    const mod = await prisma.module.create({
      data: {
        title: "M3 Admin Test Module",
        slug: `m3-admin-mod-${randomUUID().slice(0, 8)}`,
        status: "PUBLISHED",
        publishedAt: new Date(),
        orderIndex: 10,
        createdById: adminUser.id,
        updatedById: adminUser.id,
      },
    });
    moduleId = mod.id;

    const pubLesson = await prisma.lesson.create({
      data: {
        moduleId,
        title: "M3 Published Lesson",
        slug: `m3-pub-lesson-${randomUUID().slice(0, 8)}`,
        status: "PUBLISHED",
        publishedAt: new Date(),
        orderIndex: 10,
        createdById: adminUser.id,
        updatedById: adminUser.id,
      },
    });
    publishedLessonId = pubLesson.id;

    const drLesson = await prisma.lesson.create({
      data: {
        moduleId,
        title: "M3 Draft Lesson",
        slug: `m3-draft-lesson-${randomUUID().slice(0, 8)}`,
        status: "DRAFT",
        orderIndex: 20,
        createdById: adminUser.id,
        updatedById: adminUser.id,
      },
    });
    draftLessonId = drLesson.id;

    const scen = await prisma.marketScenario.create({
      data: {
        createdById: adminUser.id,
        name: "M3 Admin Test Scenario",
        description: "Test scenario",
        scenarioType: "REVERSAL",
        difficulty: "BEGINNER",
        generationType: "ADMIN_CREATED",
        timeframe: "1D",
      },
    });
    scenarioId = scen.id;
  });

  afterAll(async () => {
    const quizzes = await prisma.quiz.findMany({
      where: { lessonId: { in: [publishedLessonId, draftLessonId] } },
      select: { id: true },
    });
    const quizIds = quizzes.map((q) => q.id);
    if (quizIds.length > 0) {
      await prisma.quizXpAward.deleteMany({ where: { quizId: { in: quizIds } } });
      await prisma.userAnswer.deleteMany({ where: { quizId: { in: quizIds } } });
      await prisma.quizAttempt.deleteMany({ where: { quizId: { in: quizIds } } });
      const qIds = (
        await prisma.question.findMany({
          where: { quizId: { in: quizIds } },
          select: { id: true },
        })
      ).map((q) => q.id);
      if (qIds.length > 0) {
        await prisma.option.deleteMany({ where: { questionId: { in: qIds } } });
        await prisma.question.deleteMany({ where: { id: { in: qIds } } });
      }
      await prisma.quiz.deleteMany({ where: { id: { in: quizIds } } });
    }
    await prisma.marketScenario.deleteMany({ where: { id: scenarioId } });
    await removeTrackedUsers();
  });

  const fourOptions = (correctIdx = 0) => [
    { optionText: "Option A", isCorrect: correctIdx === 0 },
    { optionText: "Option B", isCorrect: correctIdx === 1 },
    { optionText: "Option C", isCorrect: correctIdx === 2 },
    { optionText: "Option D", isCorrect: correctIdx === 3 },
  ];

  it("blocks non-admin access to admin quiz endpoints", async () => {
    const res = await request(app)
      .get("/api/admin/quizzes")
      .set("Cookie", userCookie);
    expect(res.status).toBe(403);

    const createRes = await request(app)
      .post("/api/admin/quizzes")
      .set("Cookie", userCookie)
      .set("X-CSRF-Token", userCsrf)
      .send({
        lessonId: publishedLessonId,
        title: "Unauthorized",
        timeLimitSeconds: 300,
        passingScore: 70,
      });
    expect(createRes.status).toBe(403);
  });

  it("creates draft quiz, adds/updates/reorders questions, previews without leaking answers, and publishes", async () => {
    const createRes = await request(app)
      .post("/api/admin/quizzes")
      .set("Cookie", adminCookie)
      .set("X-CSRF-Token", adminCsrf)
      .send({
        lessonId: publishedLessonId,
        title: "Candlestick Mastery Quiz",
        description: "Assess candle reading.",
        timeLimitSeconds: 600,
        passingScore: 70,
        xpReward: 100,
      });

    expect(createRes.status).toBe(201);
    const quizId = createRes.body.data.quiz.id;
    expect(createRes.body.data.quiz.status).toBe("DRAFT");
    expect(createRes.body.data.quiz.isCurrent).toBe(false);

    // Cannot publish empty quiz
    const emptyPubRes = await request(app)
      .post(`/api/admin/quizzes/${quizId}/publish`)
      .set("Cookie", adminCookie)
      .set("X-CSRF-Token", adminCsrf);
    expect(emptyPubRes.status).toBe(409);

    // Add Question 1 with scenario
    const q1Res = await request(app)
      .post(`/api/admin/quizzes/${quizId}/questions`)
      .set("Cookie", adminCookie)
      .set("X-CSRF-Token", adminCsrf)
      .send({
        questionText: "What does a long lower wick indicate?",
        points: 5,
        explanation: "Buyers rejected lower prices.",
        scenarioId,
        options: fourOptions(1),
      });
    expect(q1Res.status).toBe(201);
    const q1Id = q1Res.body.data.question.id;

    // Add Question 2
    const q2Res = await request(app)
      .post(`/api/admin/quizzes/${quizId}/questions`)
      .set("Cookie", adminCookie)
      .set("X-CSRF-Token", adminCsrf)
      .send({
        questionText: "When is a candle bullish?",
        points: 5,
        options: fourOptions(0),
      });
    expect(q2Res.status).toBe(201);
    const q2Id = q2Res.body.data.question.id;

    // Reorder questions: q2 first, q1 second
    const reorderRes = await request(app)
      .put(`/api/admin/quizzes/${quizId}/questions/reorder`)
      .set("Cookie", adminCookie)
      .set("X-CSRF-Token", adminCsrf)
      .send({ questionIds: [q2Id, q1Id] });
    expect(reorderRes.status).toBe(200);
    expect(reorderRes.body.data.quiz.questions[0].id).toBe(q2Id);
    expect(reorderRes.body.data.quiz.questions[1].id).toBe(q1Id);

    // Preview as learner must NOT leak isCorrect or explanation
    const previewRes = await request(app)
      .get(`/api/admin/quizzes/${quizId}/preview`)
      .set("Cookie", adminCookie);
    expect(previewRes.status).toBe(200);
    const previewQ = previewRes.body.data.quiz.questions[0];
    expect(previewQ.explanation).toBeUndefined();
    expect(previewQ.options[0].isCorrect).toBeUndefined();

    // Publish quiz
    const pubRes = await request(app)
      .post(`/api/admin/quizzes/${quizId}/publish`)
      .set("Cookie", adminCookie)
      .set("X-CSRF-Token", adminCsrf);
    expect(pubRes.status).toBe(200);
    expect(pubRes.body.data.quiz.status).toBe("PUBLISHED");
    expect(pubRes.body.data.quiz.isCurrent).toBe(true);

    // Published quiz is immutable
    const editPubRes = await request(app)
      .patch(`/api/admin/quizzes/${quizId}`)
      .set("Cookie", adminCookie)
      .set("X-CSRF-Token", adminCsrf)
      .send({ title: "Mutated Title" });
    expect(editPubRes.status).toBe(409);

    const addQPubRes = await request(app)
      .post(`/api/admin/quizzes/${quizId}/questions`)
      .set("Cookie", adminCookie)
      .set("X-CSRF-Token", adminCsrf)
      .send({
        questionText: "Illegal question",
        points: 1,
        options: fourOptions(0),
      });
    expect(addQPubRes.status).toBe(409);

    // Replacement workflow: clone published quiz into new DRAFT
    const replaceRes = await request(app)
      .post(`/api/admin/quizzes/${quizId}/replace`)
      .set("Cookie", adminCookie)
      .set("X-CSRF-Token", adminCsrf);
    expect(replaceRes.status).toBe(201);
    const replacementId = replaceRes.body.data.quiz.id;
    expect(replacementId).not.toBe(quizId);
    expect(replaceRes.body.data.quiz.status).toBe("DRAFT");
    expect(replaceRes.body.data.quiz.isCurrent).toBe(false);
    expect(replaceRes.body.data.quiz.questions).toHaveLength(2);
    expect(replaceRes.body.data.quiz.questions[0].id).not.toBe(q2Id);

    // Publish replacement -> atomically retires original quiz
    const pubRepRes = await request(app)
      .post(`/api/admin/quizzes/${replacementId}/publish`)
      .set("Cookie", adminCookie)
      .set("X-CSRF-Token", adminCsrf);
    expect(pubRepRes.status).toBe(200);
    expect(pubRepRes.body.data.quiz.isCurrent).toBe(true);

    const oldQuizRes = await request(app)
      .get(`/api/admin/quizzes/${quizId}`)
      .set("Cookie", adminCookie);
    expect(oldQuizRes.body.data.quiz.isCurrent).toBe(false);
    expect(oldQuizRes.body.data.quiz.replacedByQuizId).toBe(replacementId);

    // Archive replacement quiz
    const archRes = await request(app)
      .post(`/api/admin/quizzes/${replacementId}/archive`)
      .set("Cookie", adminCookie)
      .set("X-CSRF-Token", adminCsrf);
    expect(archRes.status).toBe(200);
    expect(archRes.body.data.quiz.status).toBe("ARCHIVED");
    expect(archRes.body.data.quiz.isCurrent).toBe(false);
  });

  it("prevents publishing a quiz whose parent lesson is DRAFT", async () => {
    const createRes = await request(app)
      .post("/api/admin/quizzes")
      .set("Cookie", adminCookie)
      .set("X-CSRF-Token", adminCsrf)
      .send({
        lessonId: draftLessonId,
        title: "Draft Lesson Quiz",
        timeLimitSeconds: 300,
        passingScore: 70,
      });
    const quizId = createRes.body.data.quiz.id;

    await request(app)
      .post(`/api/admin/quizzes/${quizId}/questions`)
      .set("Cookie", adminCookie)
      .set("X-CSRF-Token", adminCsrf)
      .send({
        questionText: "Q1",
        points: 5,
        options: fourOptions(0),
      });

    const pubRes = await request(app)
      .post(`/api/admin/quizzes/${quizId}/publish`)
      .set("Cookie", adminCookie)
      .set("X-CSRF-Token", adminCsrf);
    expect(pubRes.status).toBe(409);

    // Delete unused draft quiz succeeds
    const delRes = await request(app)
      .delete(`/api/admin/quizzes/${quizId}`)
      .set("Cookie", adminCookie)
      .set("X-CSRF-Token", adminCsrf);
    expect(delRes.status).toBe(204);
  });

  it("supports passingScore = 0 and serializes concurrent publish vs edit/unpublish races safely", async () => {
    const createRes = await request(app)
      .post("/api/admin/quizzes")
      .set("Cookie", adminCookie)
      .set("X-CSRF-Token", adminCsrf)
      .send({
        lessonId: publishedLessonId,
        title: "Concurrency & Zero Threshold Quiz",
        timeLimitSeconds: 300,
        passingScore: 0,
        xpReward: 25,
      });
    expect(createRes.status).toBe(201);
    const quizId = createRes.body.data.quiz.id;

    await request(app)
      .post(`/api/admin/quizzes/${quizId}/questions`)
      .set("Cookie", adminCookie)
      .set("X-CSRF-Token", adminCsrf)
      .send({
        questionText: "Q1",
        points: 5,
        options: fourOptions(0),
      });

    // Race publishQuiz against addQuestion — one must win and the other must get 409 or succeed cleanly before publish
    const [pubRes, addRes] = await Promise.all([
      request(app)
        .post(`/api/admin/quizzes/${quizId}/publish`)
        .set("Cookie", adminCookie)
        .set("X-CSRF-Token", adminCsrf),
      request(app)
        .post(`/api/admin/quizzes/${quizId}/questions`)
        .set("Cookie", adminCookie)
        .set("X-CSRF-Token", adminCsrf)
        .send({
          questionText: "Concurrent Q2",
          points: 5,
          options: fourOptions(1),
        }),
    ]);

    expect(pubRes.status).toBe(200);
    expect([201, 409]).toContain(addRes.status);

    // Verify published quiz in DB is completely consistent
    const dbQuiz = await prisma.quiz.findUniqueOrThrow({
      where: { id: quizId },
      include: { questions: { include: { options: true } } },
    });
    expect(dbQuiz.status).toBe("PUBLISHED");
    expect(dbQuiz.passingScore).toBe(0);
    expect(dbQuiz.questions.length).toBeGreaterThanOrEqual(1);
    for (const q of dbQuiz.questions) {
      expect(q.options).toHaveLength(4);
      expect(q.options.filter((o) => o.isCorrect)).toHaveLength(1);
    }

    // Race publishQuiz on a second draft vs unpublishLesson
    const draft2Res = await request(app)
      .post("/api/admin/quizzes")
      .set("Cookie", adminCookie)
      .set("X-CSRF-Token", adminCsrf)
      .send({
        lessonId: publishedLessonId,
        title: "Race Unpublish Quiz",
        timeLimitSeconds: 300,
        passingScore: 50,
      });
    const draft2Id = draft2Res.body.data.quiz.id;
    await request(app)
      .post(`/api/admin/quizzes/${draft2Id}/questions`)
      .set("Cookie", adminCookie)
      .set("X-CSRF-Token", adminCsrf)
      .send({ questionText: "Q1", points: 5, options: fourOptions(0) });

    const [pub2Res, unpubLessonRes] = await Promise.all([
      request(app)
        .post(`/api/admin/quizzes/${draft2Id}/publish`)
        .set("Cookie", adminCookie)
        .set("X-CSRF-Token", adminCsrf),
      request(app)
        .post(`/api/admin/lessons/${publishedLessonId}/unpublish`)
        .set("Cookie", adminCookie)
        .set("X-CSRF-Token", adminCsrf),
    ]);

    expect(unpubLessonRes.status).toBe(200);
    expect([200, 409]).toContain(pub2Res.status);

    // Re-publish lesson to leave fixture clean
    await request(app)
      .post(`/api/admin/lessons/${publishedLessonId}/publish`)
      .set("Cookie", adminCookie)
      .set("X-CSRF-Token", adminCsrf);
  });
});
