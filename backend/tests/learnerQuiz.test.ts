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

describe("M3 Learner Assessment, Scoring, XP & Security (/api/learning)", () => {
  let adminUser: CreatedUser;
  let learner1: CreatedUser;
  let learner2: CreatedUser;
  let l1Cookie: string;
  let l1Csrf: string;
  let l2Cookie: string;
  let l2Csrf: string;

  let moduleId: string;
  let lessonId: string;
  let scenarioId: string;
  let quiz1Id: string;
  let q1Id: string;
  let q1CorrectOptionId: string;
  let q1WrongOptionId: string;
  let q2Id: string;
  let q2CorrectOptionId: string;

  let otherQuizId: string;
  let otherQuizQuestionId: string;
  let otherQuizOptionId: string;

  beforeAll(async () => {
    adminUser = trackUser(await createUserDirect({ role: "ADMIN" }));
    learner1 = trackUser(await createUserDirect({ role: "USER" }));
    learner2 = trackUser(await createUserDirect({ role: "USER" }));

    const l1Login = await request(app).post("/api/auth/login").send({
      identifier: learner1.email,
      password: learner1.password,
    });
    l1Cookie = sessionCookie(l1Login);
    l1Csrf = l1Login.body.data.csrfToken;

    const l2Login = await request(app).post("/api/auth/login").send({
      identifier: learner2.email,
      password: learner2.password,
    });
    l2Cookie = sessionCookie(l2Login);
    l2Csrf = l2Login.body.data.csrfToken;

    const mod = await prisma.module.create({
      data: {
        title: "M3 Learner Test Module",
        slug: `m3-learner-mod-${randomUUID().slice(0, 8)}`,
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
        title: "M3 Learner Lesson",
        slug: `m3-learner-lesson-${randomUUID().slice(0, 8)}`,
        status: "PUBLISHED",
        publishedAt: new Date(),
        orderIndex: 10,
        createdById: adminUser.id,
        updatedById: adminUser.id,
      },
    });
    lessonId = lesson.id;

    const scen = await prisma.marketScenario.create({
      data: {
        createdById: adminUser.id,
        name: "Quiz Scenario",
        description: "Bullish breakout",
        scenarioType: "BREAKOUT",
        difficulty: "BEGINNER",
        generationType: "ADMIN_CREATED",
        timeframe: "15m",
        candles: {
          create: [
            {
              sequenceIndex: 0,
              timestamp: new Date("2026-01-01T09:15:00Z"),
              open: 100,
              high: 105,
              low: 98,
              close: 104,
              volume: 1000,
            },
          ],
        },
      },
    });
    scenarioId = scen.id;

    const quiz = await prisma.quiz.create({
      data: {
        lessonId,
        createdById: adminUser.id,
        updatedById: adminUser.id,
        title: "Price Action Quiz",
        description: "Test price action concepts",
        passingScore: 50,
        timeLimitSeconds: 300,
        xpReward: 75,
        status: "PUBLISHED",
        isCurrent: true,
        publishedAt: new Date(),
      },
    });
    quiz1Id = quiz.id;

    const q1 = await prisma.question.create({
      data: {
        quizId: quiz1Id,
        scenarioId,
        questionText: "Identify the breakout candle",
        points: 5,
        orderIndex: 10,
        explanation: "Strong close near high confirms breakout.",
        options: {
          create: [
            { optionText: "Bullish Breakout", isCorrect: true, orderIndex: 0 },
            { optionText: "Bearish Engulfing", isCorrect: false, orderIndex: 1 },
            { optionText: "Doji", isCorrect: false, orderIndex: 2 },
            { optionText: "Spinning Top", isCorrect: false, orderIndex: 3 },
          ],
        },
      },
      include: { options: { orderBy: { orderIndex: "asc" } } },
    });
    q1Id = q1.id;
    q1CorrectOptionId = q1.options[0]!.id;
    q1WrongOptionId = q1.options[1]!.id;

    const q2 = await prisma.question.create({
      data: {
        quizId: quiz1Id,
        questionText: "What does volume confirm?",
        points: 5,
        orderIndex: 20,
        explanation: "High volume confirms institutional participation.",
        options: {
          create: [
            { optionText: "Participation", isCorrect: true, orderIndex: 0 },
            { optionText: "Market holiday", isCorrect: false, orderIndex: 1 },
            { optionText: "Spread widening", isCorrect: false, orderIndex: 2 },
            { optionText: "None", isCorrect: false, orderIndex: 3 },
          ],
        },
      },
      include: { options: { orderBy: { orderIndex: "asc" } } },
    });
    q2Id = q2.id;
    q2CorrectOptionId = q2.options[0]!.id;

    // Create a second unrelated quiz for cross-quiz/cross-question injection tests
    const otherQuiz = await prisma.quiz.create({
      data: {
        lessonId,
        createdById: adminUser.id,
        updatedById: adminUser.id,
        title: "Unrelated Quiz",
        passingScore: 70,
        timeLimitSeconds: 300,
        xpReward: 50,
        status: "DRAFT",
        isCurrent: false,
      },
    });
    otherQuizId = otherQuiz.id;
    const oq = await prisma.question.create({
      data: {
        quizId: otherQuizId,
        questionText: "Other Q",
        points: 1,
        orderIndex: 10,
        options: {
          create: [
            { optionText: "A", isCorrect: true, orderIndex: 0 },
            { optionText: "B", isCorrect: false, orderIndex: 1 },
            { optionText: "C", isCorrect: false, orderIndex: 2 },
            { optionText: "D", isCorrect: false, orderIndex: 3 },
          ],
        },
      },
      include: { options: true },
    });
    otherQuizQuestionId = oq.id;
    otherQuizOptionId = oq.options[0]!.id;
  });

  afterAll(async () => {
    const quizzes = await prisma.quiz.findMany({
      where: { lessonId },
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

  it("discovers quiz without leaking answers, starts & resumes same attempt, and blocks cross-user access", async () => {
    const discRes = await request(app)
      .get(`/api/learning/lessons/${lessonId}/quiz`)
      .set("Cookie", l1Cookie);
    expect(discRes.status).toBe(200);
    expect(discRes.body.data.quiz.id).toBe(quiz1Id);
    expect(discRes.body.data.quiz.questionCount).toBe(2);

    // Concurrent start requests should return the exact same IN_PROGRESS attempt
    const [startA, startB] = await Promise.all([
      request(app)
        .post(`/api/learning/quizzes/${quiz1Id}/attempts`)
        .set("Cookie", l1Cookie)
        .set("X-CSRF-Token", l1Csrf),
      request(app)
        .post(`/api/learning/quizzes/${quiz1Id}/attempts`)
        .set("Cookie", l1Cookie)
        .set("X-CSRF-Token", l1Csrf),
    ]);

    expect(startA.status).toBe(200);
    expect(startB.status).toBe(200);
    const attemptId = startA.body.data.attempt.id;
    expect(startB.body.data.attempt.id).toBe(attemptId);

    // Security: no isCorrect or explanation leaked before submission
    const qPayload = startA.body.data.attempt.questions[0];
    expect(qPayload.explanation).toBeUndefined();
    expect(qPayload.options[0].isCorrect).toBeUndefined();

    // Results cannot be viewed before submission
    const earlyRes = await request(app)
      .get(`/api/learning/attempts/${attemptId}/results`)
      .set("Cookie", l1Cookie);
    expect(earlyRes.status).toBe(409);

    // Cross-user access blocked
    const crossGet = await request(app)
      .get(`/api/learning/attempts/${attemptId}`)
      .set("Cookie", l2Cookie);
    expect(crossGet.status).toBe(403);

    const crossSave = await request(app)
      .put(`/api/learning/attempts/${attemptId}/answers`)
      .set("Cookie", l2Cookie)
      .set("X-CSRF-Token", l2Csrf)
      .send({
        answers: [{ questionId: q1Id, selectedOptionId: q1CorrectOptionId }],
      });
    expect(crossSave.status).toBe(403);

    // Cross-quiz question injection blocked
    const injectQ = await request(app)
      .put(`/api/learning/attempts/${attemptId}/answers`)
      .set("Cookie", l1Cookie)
      .set("X-CSRF-Token", l1Csrf)
      .send({
        answers: [
          {
            questionId: otherQuizQuestionId,
            selectedOptionId: otherQuizOptionId,
          },
        ],
      });
    expect(injectQ.status).toBe(400);

    // Cross-question option injection blocked
    const injectOpt = await request(app)
      .put(`/api/learning/attempts/${attemptId}/answers`)
      .set("Cookie", l1Cookie)
      .set("X-CSRF-Token", l1Csrf)
      .send({
        answers: [{ questionId: q2Id, selectedOptionId: q1CorrectOptionId }],
      });
    expect(injectOpt.status).toBe(400);

    // Scenario delivery authorized for attempt question
    const scenRes = await request(app)
      .get(`/api/learning/attempts/${attemptId}/questions/${q1Id}/scenario`)
      .set("Cookie", l1Cookie);
    expect(scenRes.status).toBe(200);
    expect(scenRes.body.data.scenario.candles).toHaveLength(1);

    // Save wrong answer first -> fail -> 0 XP
    const saveWrong = await request(app)
      .put(`/api/learning/attempts/${attemptId}/answers`)
      .set("Cookie", l1Cookie)
      .set("X-CSRF-Token", l1Csrf)
      .send({
        answers: [{ questionId: q1Id, selectedOptionId: q1WrongOptionId }],
      });
    expect(saveWrong.status).toBe(200);

    const failSubmit = await request(app)
      .post(`/api/learning/attempts/${attemptId}/submit`)
      .set("Cookie", l1Cookie)
      .set("X-CSRF-Token", l1Csrf);
    expect(failSubmit.status).toBe(200);
    expect(failSubmit.body.data.result.passed).toBe(false);
    expect(failSubmit.body.data.result.score).toBe(0);
    expect(failSubmit.body.data.result.xpAwardedForAttempt).toBe(0);
    expect(failSubmit.body.data.result.xpEarnedForLesson).toBe(false);
  });

  it("handles concurrent submissions idempotently and awards XP exactly once per lesson", async () => {
    const startRes = await request(app)
      .post(`/api/learning/quizzes/${quiz1Id}/attempts`)
      .set("Cookie", l1Cookie)
      .set("X-CSRF-Token", l1Csrf);
    const attemptId = startRes.body.data.attempt.id;

    // Answer both correctly
    await request(app)
      .put(`/api/learning/attempts/${attemptId}/answers`)
      .set("Cookie", l1Cookie)
      .set("X-CSRF-Token", l1Csrf)
      .send({
        answers: [
          { questionId: q1Id, selectedOptionId: q1CorrectOptionId },
          { questionId: q2Id, selectedOptionId: q2CorrectOptionId },
        ],
      });

    // Concurrent submit race
    const [sub1, sub2] = await Promise.all([
      request(app)
        .post(`/api/learning/attempts/${attemptId}/submit`)
        .set("Cookie", l1Cookie)
        .set("X-CSRF-Token", l1Csrf),
      request(app)
        .post(`/api/learning/attempts/${attemptId}/submit`)
        .set("Cookie", l1Cookie)
        .set("X-CSRF-Token", l1Csrf),
    ]);

    expect(sub1.status).toBe(200);
    expect(sub2.status).toBe(200);
    expect(sub1.body.data.result.passed).toBe(true);
    expect(sub1.body.data.result.score).toBe(100);

    const xpAwards = await prisma.quizXpAward.findMany({
      where: { userId: learner1.id, lessonId },
    });
    expect(xpAwards).toHaveLength(1);
    expect(xpAwards[0]!.xpAmount).toBe(75);

    // Retake & pass again -> 0 additional XP
    const retakeRes = await request(app)
      .post(`/api/learning/quizzes/${quiz1Id}/attempts`)
      .set("Cookie", l1Cookie)
      .set("X-CSRF-Token", l1Csrf);
    const retakeId = retakeRes.body.data.attempt.id;

    await request(app)
      .put(`/api/learning/attempts/${retakeId}/answers`)
      .set("Cookie", l1Cookie)
      .set("X-CSRF-Token", l1Csrf)
      .send({
        answers: [{ questionId: q1Id, selectedOptionId: q1CorrectOptionId }],
      });

    const retakeSub = await request(app)
      .post(`/api/learning/attempts/${retakeId}/submit`)
      .set("Cookie", l1Cookie)
      .set("X-CSRF-Token", l1Csrf);
    expect(retakeSub.status).toBe(200);
    expect(retakeSub.body.data.result.passed).toBe(true);
    expect(retakeSub.body.data.result.xpAwardedForAttempt).toBe(0);
    expect(retakeSub.body.data.result.xpEarnedForLesson).toBe(true);

    // XP summary endpoint
    const xpRes = await request(app)
      .get("/api/learning/xp")
      .set("Cookie", l1Cookie);
    expect(xpRes.status).toBe(200);
    expect(xpRes.body.data.totalXp).toBe(75);
  });

  it("auto-submits expired attempts and prevents saving answers after expiry", async () => {
    const startRes = await request(app)
      .post(`/api/learning/quizzes/${quiz1Id}/attempts`)
      .set("Cookie", l2Cookie)
      .set("X-CSRF-Token", l2Csrf);
    const attemptId = startRes.body.data.attempt.id;

    // Save 1 correct answer (50% = passingScore)
    await request(app)
      .put(`/api/learning/attempts/${attemptId}/answers`)
      .set("Cookie", l2Cookie)
      .set("X-CSRF-Token", l2Csrf)
      .send({
        answers: [{ questionId: q1Id, selectedOptionId: q1CorrectOptionId }],
      });

    // Force expiresAt into the past in DB
    await prisma.quizAttempt.update({
      where: { id: attemptId },
      data: { expiresAt: new Date(Date.now() - 5000) },
    });

    // Attempting to save another answer triggers auto-submit and returns 409
    const saveLate = await request(app)
      .put(`/api/learning/attempts/${attemptId}/answers`)
      .set("Cookie", l2Cookie)
      .set("X-CSRF-Token", l2Csrf)
      .send({
        answers: [{ questionId: q2Id, selectedOptionId: q2CorrectOptionId }],
      });
    expect(saveLate.status).toBe(409);

    // Results show autoSubmitted = true and score = 50%
    const res = await request(app)
      .get(`/api/learning/attempts/${attemptId}/results`)
      .set("Cookie", l2Cookie);
    expect(res.status).toBe(200);
    expect(res.body.data.result.autoSubmitted).toBe(true);
    expect(res.body.data.result.score).toBe(50);
    expect(res.body.data.result.passed).toBe(true);
  });

  it("supports explicit abandonment and allows finishing active attempts on replaced quizzes", async () => {
    // Learner 2 starts an attempt on quiz1
    const startRes = await request(app)
      .post(`/api/learning/quizzes/${quiz1Id}/attempts`)
      .set("Cookie", l2Cookie)
      .set("X-CSRF-Token", l2Csrf);
    const activeAttemptId = startRes.body.data.attempt.id;

    // Abandon test first
    const abandonRes = await request(app)
      .post(`/api/learning/attempts/${activeAttemptId}/abandon`)
      .set("Cookie", l2Cookie)
      .set("X-CSRF-Token", l2Csrf);
    expect(abandonRes.status).toBe(200);
    expect(abandonRes.body.data.attempt.status).toBe("ABANDONED");

    // Cannot submit abandoned attempt
    const subAbandoned = await request(app)
      .post(`/api/learning/attempts/${activeAttemptId}/submit`)
      .set("Cookie", l2Cookie)
      .set("X-CSRF-Token", l2Csrf);
    expect(subAbandoned.status).toBe(409);

    // Start a fresh attempt on quiz1 BEFORE replacement
    const preReplaceStart = await request(app)
      .post(`/api/learning/quizzes/${quiz1Id}/attempts`)
      .set("Cookie", l2Cookie)
      .set("X-CSRF-Token", l2Csrf);
    const preReplaceAttemptId = preReplaceStart.body.data.attempt.id;

    // Simulate publishing a replacement quiz on lessonId
    const replacementQuiz = await prisma.quiz.create({
      data: {
        lessonId,
        createdById: adminUser.id,
        updatedById: adminUser.id,
        title: "Replacement Quiz v2",
        passingScore: 70,
        timeLimitSeconds: 300,
        xpReward: 100,
        status: "PUBLISHED",
        isCurrent: false,
      },
    });
    await prisma.quiz.update({
      where: { id: quiz1Id },
      data: { isCurrent: false, replacedByQuizId: replacementQuiz.id },
    });
    await prisma.quiz.update({
      where: { id: replacementQuiz.id },
      data: { isCurrent: true, publishedAt: new Date() },
    });

    // Learner 2 can STILL finish their in-progress attempt on quiz1
    const finishOldRes = await request(app)
      .post(`/api/learning/attempts/${preReplaceAttemptId}/submit`)
      .set("Cookie", l2Cookie)
      .set("X-CSRF-Token", l2Csrf);
    expect(finishOldRes.status).toBe(200);

    // New attempts on replaced quiz1 are blocked (404)
    const newAttemptOld = await request(app)
      .post(`/api/learning/quizzes/${quiz1Id}/attempts`)
      .set("Cookie", l2Cookie)
      .set("X-CSRF-Token", l2Csrf);
    expect(newAttemptOld.status).toBe(404);
  });

  it("finalizes expired attempt on abandon without rolling back, and passes zero-score on passingScore = 0", async () => {
    const learner3 = trackUser(await createUserDirect({ role: "USER" }));
    const l3Login = await request(app).post("/api/auth/login").send({
      identifier: learner3.email,
      password: learner3.password,
    });
    const l3Cookie = sessionCookie(l3Login);
    const l3Csrf = l3Login.body.data.csrfToken;

    // Create a passingScore = 0 current quiz on a new published lesson
    const lessonZero = await prisma.lesson.create({
      data: {
        moduleId,
        title: "Zero Threshold Lesson",
        slug: `m3-zero-lesson-${randomUUID().slice(0, 8)}`,
        status: "PUBLISHED",
        publishedAt: new Date(),
        orderIndex: 30,
        createdById: adminUser.id,
        updatedById: adminUser.id,
      },
    });

    const quizZero = await prisma.quiz.create({
      data: {
        lessonId: lessonZero.id,
        createdById: adminUser.id,
        updatedById: adminUser.id,
        title: "Zero Threshold Quiz",
        passingScore: 0,
        timeLimitSeconds: 300,
        xpReward: 40,
        status: "PUBLISHED",
        isCurrent: true,
        publishedAt: new Date(),
      },
    });

    await prisma.question.create({
      data: {
        quizId: quizZero.id,
        questionText: "Sample Q",
        points: 10,
        orderIndex: 10,
        options: {
          create: [
            { optionText: "Right", isCorrect: true, orderIndex: 0 },
            { optionText: "Wrong 1", isCorrect: false, orderIndex: 1 },
            { optionText: "Wrong 2", isCorrect: false, orderIndex: 2 },
            { optionText: "Wrong 3", isCorrect: false, orderIndex: 3 },
          ],
        },
      },
    });

    // Start attempt, leave unanswered (0 points), expire it, then call /abandon
    const startRes = await request(app)
      .post(`/api/learning/quizzes/${quizZero.id}/attempts`)
      .set("Cookie", l3Cookie)
      .set("X-CSRF-Token", l3Csrf);
    expect(startRes.status).toBe(200);
    const attemptId = startRes.body.data.attempt.id;

    await prisma.quizAttempt.update({
      where: { id: attemptId },
      data: { expiresAt: new Date(Date.now() - 5000) },
    });

    const abandonRes = await request(app)
      .post(`/api/learning/attempts/${attemptId}/abandon`)
      .set("Cookie", l3Cookie)
      .set("X-CSRF-Token", l3Csrf);
    expect(abandonRes.status).toBe(409);

    // Attempt MUST be finalized as SUBMITTED (not rolled back to IN_PROGRESS!)
    const dbAttempt = await prisma.quizAttempt.findUniqueOrThrow({
      where: { id: attemptId },
    });
    expect(dbAttempt.status).toBe("SUBMITTED");
    expect(dbAttempt.autoSubmitted).toBe(true);
    expect(dbAttempt.score).toBe(0);
    expect(dbAttempt.passed).toBe(true);

    // XP awarded once on 0-score pass of 0-threshold quiz
    const xpAwards = await prisma.quizXpAward.findMany({
      where: { userId: learner3.id, lessonId: lessonZero.id },
    });
    expect(xpAwards).toHaveLength(1);
    expect(xpAwards[0]!.xpAmount).toBe(40);

    // Subsequent submit behaves idempotently without double XP
    const subAgain = await request(app)
      .post(`/api/learning/attempts/${attemptId}/submit`)
      .set("Cookie", l3Cookie)
      .set("X-CSRF-Token", l3Csrf);
    expect(subAgain.status).toBe(200);
    expect(subAgain.body.data.result.score).toBe(0);
    expect(subAgain.body.data.result.passed).toBe(true);

    // Clean up lessonZero
    await prisma.quizXpAward.deleteMany({ where: { quizId: quizZero.id } });
    await prisma.userAnswer.deleteMany({ where: { quizId: quizZero.id } });
    await prisma.quizAttempt.deleteMany({ where: { quizId: quizZero.id } });
    await prisma.option.deleteMany({ where: { question: { quizId: quizZero.id } } });
    await prisma.question.deleteMany({ where: { quizId: quizZero.id } });
    await prisma.quiz.deleteMany({ where: { id: quizZero.id } });
    await prisma.lesson.deleteMany({ where: { id: lessonZero.id } });
  });
});
