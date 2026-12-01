import { Prisma } from "../generated/prisma/client.js";
import { prisma } from "../lib/prisma.js";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationApiError,
} from "../utils/apiError.js";
import type { AnswerSubmissionItem } from "../validators/assessment.validator.js";
import {
  determineXpAwardAmount,
  scoreAttemptPure,
} from "./attemptScoring.service.js";

/* -------------------------------------------------------------------------- */
/* Learner-Safe DTOs (Never include isCorrect or explanation before submit)   */
/* -------------------------------------------------------------------------- */

export interface LearnerAttemptOptionDto {
  id: string;
  optionText: string;
  orderIndex: number;
}

export interface LearnerAttemptQuestionDto {
  id: string;
  questionText: string;
  type: "SINGLE_CHOICE";
  orderIndex: number;
  points: number;
  scenarioId: string | null;
  options: LearnerAttemptOptionDto[];
}

export interface LearnerAttemptDto {
  id: string;
  quizId: string;
  quizTitle: string;
  lessonId: string;
  passingScore: number;
  timeLimitSeconds: number;
  xpReward: number;
  status: "IN_PROGRESS" | "SUBMITTED" | "ABANDONED";
  startedAt: Date;
  expiresAt: Date;
  submittedAt: Date | null;
  abandonedAt: Date | null;
  autoSubmitted: boolean;
  serverNow: Date;
  questions: LearnerAttemptQuestionDto[];
  answers: Array<{
    questionId: string;
    selectedOptionId: string;
    answeredAt: Date;
  }>;
}

export interface LearnerLessonQuizSummaryDto {
  quiz: {
    id: string;
    lessonId: string;
    title: string;
    description: string | null;
    passingScore: number;
    timeLimitSeconds: number;
    xpReward: number;
    questionCount: number;
    totalPoints: number;
  } | null;
  learnerSummary: {
    activeAttemptId: string | null;
    activeAttemptExpiresAt: Date | null;
    attemptCount: number;
    hasPassed: boolean;
    bestScore: number | null;
    latestScore: number | null;
    xpEarnedForLesson: boolean;
    xpAmountEarned: number;
  } | null;
}

/* -------------------------------------------------------------------------- */
/* Transactional Finalization Helper (Scoring + Idempotent XP Award)          */
/* -------------------------------------------------------------------------- */

async function lockAttemptRow(
  tx: Prisma.TransactionClient,
  attemptId: string,
): Promise<{
  id: string;
  userId: string;
  quizId: string;
  status: "IN_PROGRESS" | "SUBMITTED" | "ABANDONED";
  expiresAt: Date;
} | null> {
  const rows = await tx.$queryRaw<
    Array<{
      id: string;
      userId: string;
      quizId: string;
      status: "IN_PROGRESS" | "SUBMITTED" | "ABANDONED";
      expiresAt: Date;
    }>
  >`SELECT "id", "userId", "quizId", "status", "expiresAt" FROM "QuizAttempt" WHERE "id" = ${attemptId}::uuid FOR UPDATE`;

  return rows[0] ?? null;
}

/**
 * Scores and finalizes an IN_PROGRESS attempt inside an active transaction.
 * Caller must already hold a FOR UPDATE lock on the QuizAttempt row.
 */
async function finalizeAttemptTx(
  tx: Prisma.TransactionClient,
  attemptId: string,
  userId: string,
  quizId: string,
  autoSubmitted: boolean,
  submittedAt: Date,
): Promise<{
  score: number;
  earnedPoints: number;
  totalPoints: number;
  passed: boolean;
  xpAwarded: number;
}> {
  const quiz = await tx.quiz.findUniqueOrThrow({
    where: { id: quizId },
    select: {
      id: true,
      lessonId: true,
      passingScore: true,
      xpReward: true,
      questions: {
        orderBy: [{ orderIndex: "asc" }, { id: "asc" }],
        select: {
          id: true,
          points: true,
          options: {
            where: { isCorrect: true },
            select: { id: true },
          },
        },
      },
    },
  });

  const savedAnswers = await tx.userAnswer.findMany({
    where: { attemptId },
    select: { questionId: true, selectedOptionId: true },
  });

  const scoring = scoreAttemptPure(
    quiz.questions.map((q) => ({
      id: q.id,
      points: q.points,
      correctOptionId: q.options[0]?.id ?? null,
    })),
    savedAnswers,
    quiz.passingScore,
  );

  await tx.quizAttempt.update({
    where: { id: attemptId },
    data: {
      status: "SUBMITTED",
      totalPoints: scoring.totalPoints,
      earnedPoints: scoring.earnedPoints,
      score: scoring.score,
      passed: scoring.passed,
      autoSubmitted,
      submittedAt,
    },
  });

  let xpAwarded = 0;

  if (scoring.passed && quiz.xpReward > 0) {
    const existingAward = await tx.quizXpAward.findUnique({
      where: {
        userId_lessonId: { userId, lessonId: quiz.lessonId },
      },
      select: { id: true },
    });

    const eligibleXp = determineXpAwardAmount({
      passed: scoring.passed,
      xpReward: quiz.xpReward,
      alreadyAwardedForLesson: Boolean(existingAward),
    });

    if (eligibleXp > 0) {
      const insertResult = await tx.quizXpAward.createMany({
        data: [
          {
            userId,
            lessonId: quiz.lessonId,
            quizId: quiz.id,
            attemptId,
            xpAmount: eligibleXp,
          },
        ],
        skipDuplicates: true,
      });

      if (insertResult.count > 0) {
        xpAwarded = eligibleXp;
      }
    }
  }

  return {
    score: scoring.score,
    earnedPoints: scoring.earnedPoints,
    totalPoints: scoring.totalPoints,
    passed: scoring.passed,
    xpAwarded,
  };
}

/* -------------------------------------------------------------------------- */
/* Discovery                                                                  */
/* -------------------------------------------------------------------------- */

export async function getLessonQuizSummary(
  lessonId: string,
  userId: string,
): Promise<LearnerLessonQuizSummaryDto> {
  const lesson = await prisma.lesson.findFirst({
    where: {
      id: lessonId,
      status: "PUBLISHED",
      module: { status: "PUBLISHED" },
    },
    select: { id: true },
  });

  if (!lesson) {
    throw new NotFoundError("Lesson not found or not currently published.");
  }

  const currentQuiz = await prisma.quiz.findFirst({
    where: {
      lessonId,
      status: "PUBLISHED",
      isCurrent: true,
    },
    select: {
      id: true,
      lessonId: true,
      title: true,
      description: true,
      passingScore: true,
      timeLimitSeconds: true,
      xpReward: true,
      questions: {
        select: { points: true },
      },
    },
  });

  if (!currentQuiz) {
    return { quiz: null, learnerSummary: null };
  }

  // Check if there's an expired IN_PROGRESS attempt on this quiz and finalize it cleanly
  const now = new Date();
  const activeAttempt = await prisma.quizAttempt.findFirst({
    where: {
      userId,
      quizId: currentQuiz.id,
      status: "IN_PROGRESS",
    },
    select: { id: true, expiresAt: true },
  });

  if (activeAttempt && now > activeAttempt.expiresAt) {
    await prisma.$transaction(async (tx) => {
      const locked = await lockAttemptRow(tx, activeAttempt.id);
      if (locked && locked.status === "IN_PROGRESS" && now > locked.expiresAt) {
        await finalizeAttemptTx(
          tx,
          locked.id,
          locked.userId,
          locked.quizId,
          true,
          locked.expiresAt,
        );
      }
    });
  }

  const [freshActive, submittedAttempts, xpAward] = await Promise.all([
    prisma.quizAttempt.findFirst({
      where: {
        userId,
        quizId: currentQuiz.id,
        status: "IN_PROGRESS",
      },
      select: { id: true, expiresAt: true },
    }),
    prisma.quizAttempt.findMany({
      where: {
        userId,
        quiz: { lessonId },
        status: "SUBMITTED",
      },
      orderBy: { createdAt: "desc" },
      select: {
        score: true,
        passed: true,
      },
    }),
    prisma.quizXpAward.findUnique({
      where: {
        userId_lessonId: { userId, lessonId },
      },
      select: { xpAmount: true },
    }),
  ]);

  const scores = submittedAttempts
    .map((a) => a.score)
    .filter((s): s is number => s !== null);

  return {
    quiz: {
      id: currentQuiz.id,
      lessonId: currentQuiz.lessonId,
      title: currentQuiz.title,
      description: currentQuiz.description,
      passingScore: currentQuiz.passingScore,
      timeLimitSeconds: currentQuiz.timeLimitSeconds,
      xpReward: currentQuiz.xpReward,
      questionCount: currentQuiz.questions.length,
      totalPoints: currentQuiz.questions.reduce((acc, q) => acc + q.points, 0),
    },
    learnerSummary: {
      activeAttemptId: freshActive?.id ?? null,
      activeAttemptExpiresAt: freshActive?.expiresAt ?? null,
      attemptCount: submittedAttempts.length,
      hasPassed: submittedAttempts.some((a) => a.passed === true),
      bestScore: scores.length > 0 ? Math.max(...scores) : null,
      latestScore: scores[0] ?? null,
      xpEarnedForLesson: Boolean(xpAward),
      xpAmountEarned: xpAward?.xpAmount ?? 0,
    },
  };
}

/* -------------------------------------------------------------------------- */
/* Attempt Lifecycle                                                          */
/* -------------------------------------------------------------------------- */

async function buildLearnerAttemptDto(
  attemptId: string,
): Promise<LearnerAttemptDto> {
  const attempt = await prisma.quizAttempt.findUniqueOrThrow({
    where: { id: attemptId },
    select: {
      id: true,
      quizId: true,
      status: true,
      startedAt: true,
      expiresAt: true,
      submittedAt: true,
      abandonedAt: true,
      autoSubmitted: true,
      quiz: {
        select: {
          title: true,
          lessonId: true,
          passingScore: true,
          timeLimitSeconds: true,
          xpReward: true,
          questions: {
            orderBy: [{ orderIndex: "asc" }, { id: "asc" }],
            select: {
              id: true,
              questionText: true,
              type: true,
              orderIndex: true,
              points: true,
              scenarioId: true,
              options: {
                orderBy: [{ orderIndex: "asc" }, { id: "asc" }],
                select: {
                  id: true,
                  optionText: true,
                  orderIndex: true,
                },
              },
            },
          },
        },
      },
      answers: {
        select: {
          questionId: true,
          selectedOptionId: true,
          answeredAt: true,
        },
      },
    },
  });

  return {
    id: attempt.id,
    quizId: attempt.quizId,
    quizTitle: attempt.quiz.title,
    lessonId: attempt.quiz.lessonId,
    passingScore: attempt.quiz.passingScore,
    timeLimitSeconds: attempt.quiz.timeLimitSeconds,
    xpReward: attempt.quiz.xpReward,
    status: attempt.status,
    startedAt: attempt.startedAt,
    expiresAt: attempt.expiresAt,
    submittedAt: attempt.submittedAt,
    abandonedAt: attempt.abandonedAt,
    autoSubmitted: attempt.autoSubmitted,
    serverNow: new Date(),
    questions: attempt.quiz.questions,
    answers: attempt.answers,
  };
}

/**
 * Starts a new attempt or resumes an existing active IN_PROGRESS attempt.
 * Enforces quiz eligibility (PUBLISHED + isCurrent + published lesson/module).
 */
export async function startOrResumeAttempt(
  userId: string,
  quizId: string,
): Promise<LearnerAttemptDto> {
  const quiz = await prisma.quiz.findFirst({
    where: {
      id: quizId,
      status: "PUBLISHED",
      isCurrent: true,
      lesson: {
        status: "PUBLISHED",
        module: { status: "PUBLISHED" },
      },
    },
    select: {
      id: true,
      timeLimitSeconds: true,
    },
  });

  if (!quiz) {
    throw new NotFoundError(
      "Quiz not found or not currently available for new attempts.",
    );
  }

  let attemptId: string;

  try {
    attemptId = await prisma.$transaction(async (tx) => {
      const now = new Date();
      const existing = await tx.quizAttempt.findFirst({
        where: {
          userId,
          quizId,
          status: "IN_PROGRESS",
        },
        select: { id: true, expiresAt: true },
      });

      if (existing) {
        if (now <= existing.expiresAt) {
          return existing.id;
        }
        // Expired active attempt -> auto-submit before creating a new attempt
        const locked = await lockAttemptRow(tx, existing.id);
        if (locked && locked.status === "IN_PROGRESS" && now > locked.expiresAt) {
          await finalizeAttemptTx(
            tx,
            locked.id,
            locked.userId,
            locked.quizId,
            true,
            locked.expiresAt,
          );
        }
      }

      const expiresAt = new Date(now.getTime() + quiz.timeLimitSeconds * 1000);
      const created = await tx.quizAttempt.create({
        data: {
          userId,
          quizId,
          status: "IN_PROGRESS",
          startedAt: now,
          expiresAt,
        },
        select: { id: true },
      });

      return created.id;
    });
  } catch (err) {
    // Handle concurrent start race cleanly via partial unique index P2002
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      const existing = await prisma.quizAttempt.findFirst({
        where: { userId, quizId, status: "IN_PROGRESS" },
        select: { id: true },
      });
      if (existing) {
        return buildLearnerAttemptDto(existing.id);
      }
    }
    throw err;
  }

  return buildLearnerAttemptDto(attemptId);
}

export async function getAttemptState(
  userId: string,
  attemptId: string,
): Promise<LearnerAttemptDto> {
  const attempt = await prisma.quizAttempt.findUnique({
    where: { id: attemptId },
    select: { id: true, userId: true, status: true, expiresAt: true },
  });

  if (!attempt) {
    throw new NotFoundError("Quiz attempt not found.");
  }

  if (attempt.userId !== userId) {
    throw new ForbiddenError("You do not have access to this quiz attempt.");
  }

  const now = new Date();
  if (attempt.status === "IN_PROGRESS" && now > attempt.expiresAt) {
    await prisma.$transaction(async (tx) => {
      const locked = await lockAttemptRow(tx, attemptId);
      if (locked && locked.status === "IN_PROGRESS" && now > locked.expiresAt) {
        await finalizeAttemptTx(
          tx,
          locked.id,
          locked.userId,
          locked.quizId,
          true,
          locked.expiresAt,
        );
      }
    });
  }

  return buildLearnerAttemptDto(attemptId);
}

export async function saveAttemptAnswers(
  userId: string,
  attemptId: string,
  answers: AnswerSubmissionItem[],
) {
  let expiredAutoSubmitted = false;

  await prisma.$transaction(async (tx) => {
    const locked = await lockAttemptRow(tx, attemptId);
    if (!locked) {
      throw new NotFoundError("Quiz attempt not found.");
    }

    if (locked.userId !== userId) {
      throw new ForbiddenError("You do not have access to this quiz attempt.");
    }

    if (locked.status !== "IN_PROGRESS") {
      throw new ConflictError(
        `Cannot save answers because attempt is already ${locked.status}.`,
      );
    }

    const now = new Date();
    if (now > locked.expiresAt) {
      await finalizeAttemptTx(
        tx,
        locked.id,
        locked.userId,
        locked.quizId,
        true,
        locked.expiresAt,
      );
      expiredAutoSubmitted = true;
      return;
    }

    // Validate all questionIds belong to attempt.quizId and selectedOptionIds belong to questionId
    const questionIds = answers.map((a) => a.questionId);
    const validQuestions = await tx.question.findMany({
      where: {
        quizId: locked.quizId,
        id: { in: questionIds },
      },
      select: {
        id: true,
        options: {
          select: { id: true },
        },
      },
    });

    const optionMap = new Map<string, Set<string>>();
    for (const q of validQuestions) {
      optionMap.set(q.id, new Set(q.options.map((o) => o.id)));
    }

    for (const item of answers) {
      const validOptions = optionMap.get(item.questionId);
      if (!validOptions) {
        throw new ValidationApiError("Invalid answer submission.", {
          questionId: `Question ${item.questionId} does not belong to this quiz.`,
        });
      }
      if (!validOptions.has(item.selectedOptionId)) {
        throw new ValidationApiError("Invalid answer submission.", {
          selectedOptionId: `Option ${item.selectedOptionId} does not belong to question ${item.questionId}.`,
        });
      }
    }

    for (const item of answers) {
      await tx.userAnswer.upsert({
        where: {
          attemptId_questionId: {
            attemptId,
            questionId: item.questionId,
          },
        },
        create: {
          attemptId,
          quizId: locked.quizId,
          questionId: item.questionId,
          selectedOptionId: item.selectedOptionId,
          answeredAt: now,
        },
        update: {
          selectedOptionId: item.selectedOptionId,
          answeredAt: now,
        },
      });
    }
  });

  if (expiredAutoSubmitted) {
    throw new ConflictError("Attempt has expired and was automatically submitted.");
  }

  return buildLearnerAttemptDto(attemptId);
}

export async function submitAttempt(userId: string, attemptId: string) {
  await prisma.$transaction(async (tx) => {
    const locked = await lockAttemptRow(tx, attemptId);
    if (!locked) {
      throw new NotFoundError("Quiz attempt not found.");
    }

    if (locked.userId !== userId) {
      throw new ForbiddenError("You do not have access to this quiz attempt.");
    }

    if (locked.status === "ABANDONED") {
      throw new ConflictError("Cannot submit an abandoned attempt.");
    }

    if (locked.status === "SUBMITTED") {
      // Idempotent: already scored and finalized
      return;
    }

    const now = new Date();
    const isExpired = now > locked.expiresAt;
    await finalizeAttemptTx(
      tx,
      locked.id,
      locked.userId,
      locked.quizId,
      isExpired,
      isExpired ? locked.expiresAt : now,
    );
  });

  return getAttemptResults(userId, attemptId);
}

export async function abandonAttempt(userId: string, attemptId: string) {
  let expiredAutoSubmitted = false;

  await prisma.$transaction(async (tx) => {
    const locked = await lockAttemptRow(tx, attemptId);
    if (!locked) {
      throw new NotFoundError("Quiz attempt not found.");
    }

    if (locked.userId !== userId) {
      throw new ForbiddenError("You do not have access to this quiz attempt.");
    }

    if (locked.status === "SUBMITTED") {
      throw new ConflictError("Cannot abandon a submitted attempt.");
    }

    if (locked.status === "ABANDONED") {
      return;
    }

    const now = new Date();
    if (now > locked.expiresAt) {
      await finalizeAttemptTx(
        tx,
        locked.id,
        locked.userId,
        locked.quizId,
        true,
        locked.expiresAt,
      );
      expiredAutoSubmitted = true;
      return;
    }

    await tx.quizAttempt.update({
      where: { id: attemptId },
      data: {
        status: "ABANDONED",
        abandonedAt: now,
      },
    });
  });

  if (expiredAutoSubmitted) {
    throw new ConflictError(
      "Attempt had already expired and was automatically submitted.",
    );
  }

  return buildLearnerAttemptDto(attemptId);
}

/* -------------------------------------------------------------------------- */
/* Results, History & XP Summary                                              */
/* -------------------------------------------------------------------------- */

export async function getAttemptResults(userId: string, attemptId: string) {
  const attempt = await prisma.quizAttempt.findUnique({
    where: { id: attemptId },
    include: {
      xpAward: { select: { xpAmount: true, awardedAt: true } },
      quiz: {
        select: {
          id: true,
          lessonId: true,
          title: true,
          description: true,
          passingScore: true,
          timeLimitSeconds: true,
          xpReward: true,
          isCurrent: true,
          lesson: {
            select: {
              id: true,
              title: true,
              slug: true,
              module: {
                select: {
                  id: true,
                  title: true,
                  slug: true,
                },
              },
            },
          },
          questions: {
            orderBy: [{ orderIndex: "asc" }, { id: "asc" }],
            include: {
              options: {
                orderBy: [{ orderIndex: "asc" }, { id: "asc" }],
              },
            },
          },
        },
      },
      answers: true,
    },
  });

  if (!attempt) {
    throw new NotFoundError("Quiz attempt not found.");
  }

  if (attempt.userId !== userId) {
    throw new ForbiddenError("You do not have access to this quiz attempt.");
  }

  if (attempt.status !== "SUBMITTED") {
    throw new ConflictError(
      "Attempt results are only available after submission.",
    );
  }

  const lessonXpAward = await prisma.quizXpAward.findUnique({
    where: {
      userId_lessonId: { userId, lessonId: attempt.quiz.lessonId },
    },
    select: { xpAmount: true, awardedAt: true },
  });

  const answerMap = new Map<string, string>();
  for (const ans of attempt.answers) {
    answerMap.set(ans.questionId, ans.selectedOptionId);
  }

  // Compute attempt number for this user on this quiz
  const attemptNumber = await prisma.quizAttempt.count({
    where: {
      userId,
      quizId: attempt.quizId,
      createdAt: { lte: attempt.createdAt },
    },
  });

  const reviewQuestions = attempt.quiz.questions.map((q) => {
    const selectedOptionId = answerMap.get(q.id) ?? null;
    const correctOption = q.options.find((o) => o.isCorrect);
    const isCorrect =
      selectedOptionId !== null &&
      correctOption !== undefined &&
      selectedOptionId === correctOption.id;

    return {
      id: q.id,
      questionText: q.questionText,
      points: q.points,
      pointsEarned: isCorrect ? q.points : 0,
      orderIndex: q.orderIndex,
      scenarioId: q.scenarioId,
      explanation: q.explanation,
      selectedOptionId,
      correctOptionId: correctOption?.id ?? null,
      isCorrect,
      options: q.options.map((o) => ({
        id: o.id,
        optionText: o.optionText,
        orderIndex: o.orderIndex,
        isCorrect: o.isCorrect,
      })),
    };
  });

  return {
    attemptId: attempt.id,
    attemptNumber,
    quizId: attempt.quizId,
    quizTitle: attempt.quiz.title,
    passingScore: attempt.quiz.passingScore,
    isCurrentQuiz: attempt.quiz.isCurrent,
    lesson: attempt.quiz.lesson,
    status: attempt.status,
    score: attempt.score ?? 0,
    earnedPoints: attempt.earnedPoints ?? 0,
    totalPoints: attempt.totalPoints ?? 0,
    passed: attempt.passed ?? false,
    autoSubmitted: attempt.autoSubmitted,
    startedAt: attempt.startedAt,
    submittedAt: attempt.submittedAt,
    durationTakenSeconds:
      attempt.submittedAt && attempt.startedAt
        ? Math.max(
            0,
            Math.round(
              (attempt.submittedAt.getTime() - attempt.startedAt.getTime()) /
                1000,
            ),
          )
        : 0,
    xpAwardedForAttempt: attempt.xpAward?.xpAmount ?? 0,
    xpEarnedForLesson: Boolean(lessonXpAward),
    questions: reviewQuestions,
  };
}

export async function getQuizAttemptHistory(userId: string, quizId: string) {
  const quiz = await prisma.quiz.findUnique({
    where: { id: quizId },
    select: {
      id: true,
      title: true,
      lessonId: true,
      passingScore: true,
      xpReward: true,
      isCurrent: true,
      status: true,
    },
  });

  if (!quiz) {
    throw new NotFoundError("Quiz not found.");
  }

  // Include attempts across all quizzes for this lesson or specifically this quiz?
  // Provide attempts for this quiz + lesson XP status.
  const attempts = await prisma.quizAttempt.findMany({
    where: { userId, quizId },
    orderBy: { createdAt: "desc" },
    include: {
      xpAward: { select: { xpAmount: true } },
    },
  });

  const submitted = attempts.filter((a) => a.status === "SUBMITTED");
  const scores = submitted
    .map((a) => a.score)
    .filter((s): s is number => s !== null);

  const lessonXpAward = await prisma.quizXpAward.findUnique({
    where: {
      userId_lessonId: { userId, lessonId: quiz.lessonId },
    },
    select: { xpAmount: true, awardedAt: true },
  });

  return {
    quiz,
    bestScore: scores.length > 0 ? Math.max(...scores) : null,
    latestScore: scores.length > 0 ? scores[0] : null,
    hasPassed: submitted.some((a) => a.passed === true),
    xpEarnedForLesson: Boolean(lessonXpAward),
    xpAmountEarned: lessonXpAward?.xpAmount ?? 0,
    attempts: attempts.map((a) => ({
      id: a.id,
      status: a.status,
      score: a.score,
      earnedPoints: a.earnedPoints,
      totalPoints: a.totalPoints,
      passed: a.passed,
      autoSubmitted: a.autoSubmitted,
      xpAwarded: a.xpAward?.xpAmount ?? 0,
      startedAt: a.startedAt,
      expiresAt: a.expiresAt,
      submittedAt: a.submittedAt,
      abandonedAt: a.abandonedAt,
    })),
  };
}

export async function getLearnerXpSummary(userId: string) {
  const awards = await prisma.quizXpAward.findMany({
    where: { userId },
    orderBy: { awardedAt: "desc" },
    include: {
      lesson: { select: { id: true, title: true, slug: true } },
      quiz: { select: { id: true, title: true } },
    },
  });

  const totalXp = awards.reduce((sum, a) => sum + a.xpAmount, 0);

  return {
    totalXp,
    awardsCount: awards.length,
    awards: awards.map((a) => ({
      id: a.id,
      xpAmount: a.xpAmount,
      awardedAt: a.awardedAt,
      lesson: a.lesson,
      quiz: a.quiz,
      attemptId: a.attemptId,
    })),
  };
}

/* -------------------------------------------------------------------------- */
/* Assessment Scenario Delivery                                               */
/* -------------------------------------------------------------------------- */

export async function getAttemptQuestionScenarioData(
  userId: string,
  attemptId: string,
  questionId: string,
) {
  const attempt = await prisma.quizAttempt.findUnique({
    where: { id: attemptId },
    select: {
      id: true,
      userId: true,
      quizId: true,
      quiz: {
        select: {
          lesson: {
            select: {
              status: true,
              module: { select: { status: true } },
            },
          },
        },
      },
    },
  });

  if (!attempt) {
    throw new NotFoundError("Quiz attempt not found.");
  }

  if (attempt.userId !== userId) {
    throw new ForbiddenError("You do not have access to this quiz attempt.");
  }

  if (
    attempt.quiz.lesson.status !== "PUBLISHED" ||
    attempt.quiz.lesson.module.status !== "PUBLISHED"
  ) {
    throw new NotFoundError("Associated lesson is not currently published.");
  }

  const question = await prisma.question.findFirst({
    where: {
      id: questionId,
      quizId: attempt.quizId,
    },
    select: {
      id: true,
      scenarioId: true,
    },
  });

  if (!question || !question.scenarioId) {
    throw new NotFoundError(
      "No scenario is associated with this question in this attempt.",
    );
  }

  const scenario = await prisma.marketScenario.findUnique({
    where: { id: question.scenarioId },
    include: {
      candles: {
        orderBy: { sequenceIndex: "asc" },
      },
    },
  });

  if (!scenario) {
    throw new NotFoundError("Market scenario not found.");
  }

  const candles = scenario.candles.map((c) => ({
    sequenceIndex: c.sequenceIndex,
    timestamp: c.timestamp,
    open: Number(c.open),
    high: Number(c.high),
    low: Number(c.low),
    close: Number(c.close),
    volume: c.volume !== null ? Number(c.volume) : null,
  }));

  return {
    metadata: {
      id: scenario.id,
      name: scenario.name,
      description: scenario.description,
      scenarioType: scenario.scenarioType,
      difficulty: scenario.difficulty,
      timeframe: scenario.timeframe,
      totalCandles: candles.length,
    },
    interaction: {
      interactive: true,
      initialCandlesVisible: candles.length,
      showVolume: true,
    },
    annotations: [],
    candles,
  };
}
