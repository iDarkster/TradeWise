import { Prisma } from "../generated/prisma/client.js";
import { prisma } from "../lib/prisma.js";
import {
  ConflictError,
  NotFoundError,
  ValidationApiError,
} from "../utils/apiError.js";
import type {
  CreateQuestionInput,
  CreateQuizInput,
  QuizStatus,
  UpdateQuestionInput,
  UpdateQuizInput,
} from "../validators/assessment.validator.js";

/* -------------------------------------------------------------------------- */
/* Query & Response Types                                                     */
/* -------------------------------------------------------------------------- */

export interface QuizListQuery {
  page?: number | undefined;
  limit?: number | undefined;
  search?: string | undefined;
  status?: QuizStatus | undefined;
  lessonId?: string | undefined;
  moduleId?: string | undefined;
  sortBy?: "createdAt" | "updatedAt" | "title" | "passingScore" | undefined;
  order?: "asc" | "desc" | undefined;
}

/* -------------------------------------------------------------------------- */
/* Admin Quiz Operations                                                      */
/* -------------------------------------------------------------------------- */

export async function listQuizzes(query: QuizListQuery) {
  const page = query.page ?? 1;
  const limit = query.limit ?? 20;
  const skip = (page - 1) * limit;

  const where: Prisma.QuizWhereInput = {};

  if (query.status) {
    where.status = query.status;
  }

  if (query.lessonId) {
    where.lessonId = query.lessonId;
  }

  if (query.moduleId) {
    where.lesson = { moduleId: query.moduleId };
  }

  if (query.search) {
    const search = query.search.trim();
    if (search.length > 0) {
      where.OR = [
        { title: { contains: search, mode: "insensitive" } },
        { description: { contains: search, mode: "insensitive" } },
      ];
    }
  }

  const sortBy = query.sortBy ?? "createdAt";
  const order = query.order ?? "desc";

  const [quizzes, total] = await Promise.all([
    prisma.quiz.findMany({
      where,
      skip,
      take: limit,
      orderBy: [{ [sortBy]: order }, { id: "asc" }],
      include: {
        lesson: {
          select: {
            id: true,
            title: true,
            slug: true,
            status: true,
            module: {
              select: {
                id: true,
                title: true,
                slug: true,
                status: true,
              },
            },
          },
        },
        _count: {
          select: {
            questions: true,
            attempts: true,
          },
        },
      },
    }),
    prisma.quiz.count({ where }),
  ]);

  return {
    quizzes: quizzes.map((q) => ({
      id: q.id,
      lessonId: q.lessonId,
      title: q.title,
      description: q.description,
      passingScore: q.passingScore,
      timeLimitSeconds: q.timeLimitSeconds,
      xpReward: q.xpReward,
      status: q.status,
      isCurrent: q.isCurrent,
      replacedByQuizId: q.replacedByQuizId,
      publishedAt: q.publishedAt,
      createdAt: q.createdAt,
      updatedAt: q.updatedAt,
      lesson: q.lesson,
      questionCount: q._count.questions,
      attemptCount: q._count.attempts,
    })),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 1,
    },
  };
}

export async function createQuiz(adminUserId: string, input: CreateQuizInput) {
  const lesson = await prisma.lesson.findUnique({
    where: { id: input.lessonId },
    select: { id: true },
  });

  if (!lesson) {
    throw new NotFoundError("Lesson not found.");
  }

  const quiz = await prisma.quiz.create({
    data: {
      lessonId: input.lessonId,
      createdById: adminUserId,
      updatedById: adminUserId,
      title: input.title,
      description: input.description ?? null,
      timeLimitSeconds: input.timeLimitSeconds,
      passingScore: input.passingScore,
      xpReward: input.xpReward ?? 0,
      status: "DRAFT",
      isCurrent: false,
    },
  });

  return getQuizDetails(quiz.id);
}

export async function getQuizDetails(quizId: string) {
  const quiz = await prisma.quiz.findUnique({
    where: { id: quizId },
    include: {
      lesson: {
        select: {
          id: true,
          title: true,
          slug: true,
          status: true,
          module: {
            select: {
              id: true,
              title: true,
              slug: true,
              status: true,
            },
          },
        },
      },
      createdBy: {
        select: {
          id: true,
          email: true,
          profile: { select: { username: true, fullName: true } },
        },
      },
      updatedBy: {
        select: {
          id: true,
          email: true,
          profile: { select: { username: true, fullName: true } },
        },
      },
      questions: {
        orderBy: [{ orderIndex: "asc" }, { id: "asc" }],
        include: {
          options: {
            orderBy: [{ orderIndex: "asc" }, { id: "asc" }],
          },
          scenario: {
            select: {
              id: true,
              name: true,
              timeframe: true,
              difficulty: true,
            },
          },
        },
      },
      _count: {
        select: {
          attempts: true,
          xpAwards: true,
        },
      },
    },
  });

  if (!quiz) {
    throw new NotFoundError("Quiz not found.");
  }

  return {
    id: quiz.id,
    lessonId: quiz.lessonId,
    title: quiz.title,
    description: quiz.description,
    passingScore: quiz.passingScore,
    timeLimitSeconds: quiz.timeLimitSeconds,
    xpReward: quiz.xpReward,
    status: quiz.status,
    isCurrent: quiz.isCurrent,
    replacedByQuizId: quiz.replacedByQuizId,
    publishedAt: quiz.publishedAt,
    createdAt: quiz.createdAt,
    updatedAt: quiz.updatedAt,
    lesson: quiz.lesson,
    createdBy: quiz.createdBy,
    updatedBy: quiz.updatedBy,
    attemptCount: quiz._count.attempts,
    xpAwardCount: quiz._count.xpAwards,
    questions: quiz.questions,
  };
}

async function lockQuizRow(
  tx: Prisma.TransactionClient,
  quizId: string,
): Promise<{ id: string; status: QuizStatus; lessonId: string } | null> {
  const rows = await tx.$queryRaw<
    Array<{ id: string; status: QuizStatus; lessonId: string }>
  >`SELECT "id", "status", "lessonId" FROM "Quiz" WHERE "id" = ${quizId}::uuid FOR UPDATE`;

  return rows[0] ?? null;
}

export async function updateQuiz(
  adminUserId: string,
  quizId: string,
  input: UpdateQuizInput,
) {
  await prisma.$transaction(async (tx) => {
    const existing = await lockQuizRow(tx, quizId);

    if (!existing) {
      throw new NotFoundError("Quiz not found.");
    }

    if (existing.status !== "DRAFT") {
      throw new ConflictError(
        "Published or archived quizzes are immutable. Create a replacement draft to make changes.",
      );
    }

    await tx.quiz.update({
      where: { id: quizId },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.timeLimitSeconds !== undefined
          ? { timeLimitSeconds: input.timeLimitSeconds }
          : {}),
        ...(input.passingScore !== undefined ? { passingScore: input.passingScore } : {}),
        ...(input.xpReward !== undefined ? { xpReward: input.xpReward } : {}),
        updatedById: adminUserId,
      },
    });
  });

  return getQuizDetails(quizId);
}

/**
 * Validates and publishes a DRAFT quiz transactionally.
 * Atomically retires any prior current published quiz for the same lesson.
 */
export async function publishQuiz(adminUserId: string, quizId: string) {
  await prisma.$transaction(async (tx) => {
    const lockedQuiz = await lockQuizRow(tx, quizId);
    if (!lockedQuiz) {
      throw new NotFoundError("Quiz not found.");
    }
    if (lockedQuiz.status !== "DRAFT") {
      throw new ConflictError("Only DRAFT quizzes can be published.");
    }

    // Lock parent Lesson and Module FOR SHARE to prevent concurrent unpublish/archive during validation
    await tx.$queryRaw`
      SELECT l."id"
      FROM "Lesson" l
      JOIN "Module" m ON m."id" = l."moduleId"
      WHERE l."id" = ${lockedQuiz.lessonId}::uuid
      FOR SHARE OF l, m
    `;

    const quiz = await tx.quiz.findUniqueOrThrow({
      where: { id: quizId },
      include: {
        lesson: {
          include: {
            module: { select: { id: true, status: true } },
          },
        },
        questions: {
          orderBy: { orderIndex: "asc" },
          include: {
            options: {
              orderBy: { orderIndex: "asc" },
            },
          },
        },
      },
    });

    if (!quiz) {
      throw new NotFoundError("Quiz not found.");
    }

    if (quiz.status !== "DRAFT") {
      throw new ConflictError("Only DRAFT quizzes can be published.");
    }

    if (quiz.lesson.status !== "PUBLISHED" || quiz.lesson.module.status !== "PUBLISHED") {
      throw new ConflictError(
        "Quiz cannot be published until both its parent lesson and module are PUBLISHED.",
      );
    }

    if (!quiz.title || quiz.title.trim().length === 0) {
      throw new ValidationApiError("Quiz validation failed.", {
        title: "Quiz title is required before publishing.",
      });
    }

    if (quiz.passingScore < 0 || quiz.passingScore > 100) {
      throw new ValidationApiError("Quiz validation failed.", {
        passingScore: "Passing score must be between 0 and 100.",
      });
    }

    if (quiz.timeLimitSeconds <= 0) {
      throw new ValidationApiError("Quiz validation failed.", {
        timeLimitSeconds: "Time limit must be greater than zero.",
      });
    }

    if (quiz.questions.length === 0) {
      throw new ConflictError("Cannot publish a quiz with zero questions.");
    }

    const seenQuestionOrders = new Set<number>();
    for (let i = 0; i < quiz.questions.length; i++) {
      const q = quiz.questions[i]!;
      if (!q.questionText || q.questionText.trim().length === 0) {
        throw new ConflictError(`Question #${i + 1} has empty text.`);
      }
      if (q.points <= 0) {
        throw new ConflictError(`Question #${i + 1} must have positive points.`);
      }
      if (seenQuestionOrders.has(q.orderIndex)) {
        throw new ConflictError(`Duplicate question orderIndex (${q.orderIndex}).`);
      }
      seenQuestionOrders.add(q.orderIndex);

      if (q.scenarioId) {
        const scenario = await tx.marketScenario.findUnique({
          where: { id: q.scenarioId },
          select: { id: true },
        });
        if (!scenario) {
          throw new ConflictError(
            `Question #${i + 1} references a non-existent MarketScenario.`,
          );
        }
      }

      if (q.options.length !== 4) {
        throw new ConflictError(
          `Question #${i + 1} must have exactly 4 options (found ${q.options.length}).`,
        );
      }

      const correctCount = q.options.filter((o) => o.isCorrect).length;
      if (correctCount !== 1) {
        throw new ConflictError(
          `Question #${i + 1} must have exactly 1 correct option (found ${correctCount}).`,
        );
      }
    }

    // Retire any existing current published quiz for this lesson
    await tx.quiz.updateMany({
      where: {
        lessonId: quiz.lessonId,
        isCurrent: true,
        id: { not: quiz.id },
      },
      data: {
        isCurrent: false,
        replacedByQuizId: quiz.id,
        updatedById: adminUserId,
      },
    });

    await tx.quiz.update({
      where: { id: quiz.id },
      data: {
        status: "PUBLISHED",
        isCurrent: true,
        publishedAt: new Date(),
        updatedById: adminUserId,
      },
    });
  });

  return getQuizDetails(quizId);
}

/**
 * Clones a PUBLISHED (or ARCHIVED) quiz into a new editable DRAFT quiz.
 * Copies questions and options with independent IDs; does not copy attempts or XP.
 */
export async function replaceQuiz(adminUserId: string, quizId: string) {
  const newQuizId = await prisma.$transaction(async (tx) => {
    const source = await tx.quiz.findUnique({
      where: { id: quizId },
      include: {
        questions: {
          orderBy: [{ orderIndex: "asc" }, { id: "asc" }],
          include: {
            options: {
              orderBy: [{ orderIndex: "asc" }, { id: "asc" }],
            },
          },
        },
      },
    });

    if (!source) {
      throw new NotFoundError("Quiz not found.");
    }

    if (source.status === "DRAFT") {
      throw new ConflictError(
        "Quiz is already a DRAFT. Edit it directly instead of creating a replacement.",
      );
    }

    const clonedQuiz = await tx.quiz.create({
      data: {
        lessonId: source.lessonId,
        createdById: adminUserId,
        updatedById: adminUserId,
        title: source.title,
        description: source.description,
        passingScore: source.passingScore,
        timeLimitSeconds: source.timeLimitSeconds,
        xpReward: source.xpReward,
        status: "DRAFT",
        isCurrent: false,
      },
    });

    for (const q of source.questions) {
      await tx.question.create({
        data: {
          quizId: clonedQuiz.id,
          scenarioId: q.scenarioId,
          questionText: q.questionText,
          type: q.type,
          orderIndex: q.orderIndex,
          points: q.points,
          explanation: q.explanation,
          options: {
            create: q.options.map((o) => ({
              optionText: o.optionText,
              orderIndex: o.orderIndex,
              isCorrect: o.isCorrect,
            })),
          },
        },
      });
    }

    return clonedQuiz.id;
  });

  return getQuizDetails(newQuizId);
}

export async function archiveQuiz(adminUserId: string, quizId: string) {
  const existing = await prisma.quiz.findUnique({
    where: { id: quizId },
    select: { id: true, status: true },
  });

  if (!existing) {
    throw new NotFoundError("Quiz not found.");
  }

  if (existing.status === "ARCHIVED") {
    throw new ConflictError("Quiz is already archived.");
  }

  await prisma.quiz.update({
    where: { id: quizId },
    data: {
      status: "ARCHIVED",
      isCurrent: false,
      updatedById: adminUserId,
    },
  });

  return getQuizDetails(quizId);
}

export async function deleteQuiz(quizId: string) {
  await prisma.$transaction(async (tx) => {
    const existing = await tx.quiz.findUnique({
      where: { id: quizId },
      include: {
        _count: {
          select: { attempts: true, xpAwards: true },
        },
      },
    });

    if (!existing) {
      throw new NotFoundError("Quiz not found.");
    }

    if (existing.status !== "DRAFT") {
      throw new ConflictError("Only DRAFT quizzes can be deleted. Archive it instead.");
    }

    if (existing._count.attempts > 0 || existing._count.xpAwards > 0) {
      throw new ConflictError(
        "Cannot delete quiz because historical attempts or XP awards reference it.",
      );
    }

    const questionIds = (
      await tx.question.findMany({
        where: { quizId },
        select: { id: true },
      })
    ).map((q) => q.id);

    if (questionIds.length > 0) {
      await tx.option.deleteMany({
        where: { questionId: { in: questionIds } },
      });
      await tx.question.deleteMany({
        where: { quizId },
      });
    }

    await tx.quiz.delete({
      where: { id: quizId },
    });
  });
}

/* -------------------------------------------------------------------------- */
/* Admin Question Management                                                  */
/* -------------------------------------------------------------------------- */

export async function addQuestion(
  adminUserId: string,
  quizId: string,
  input: CreateQuestionInput,
) {
  const createdQuestionId = await prisma.$transaction(async (tx) => {
    const quiz = await lockQuizRow(tx, quizId);

    if (!quiz) {
      throw new NotFoundError("Quiz not found.");
    }

    if (quiz.status !== "DRAFT") {
      throw new ConflictError("Cannot add questions to a non-DRAFT quiz.");
    }

    if (input.scenarioId) {
      const scenario = await tx.marketScenario.findUnique({
        where: { id: input.scenarioId },
        select: { id: true },
      });
      if (!scenario) {
        throw new NotFoundError("Referenced MarketScenario not found.");
      }
    }

    let orderIndex = input.orderIndex;
    if (orderIndex === undefined) {
      const maxAgg = await tx.question.aggregate({
        where: { quizId },
        _max: { orderIndex: true },
      });
      orderIndex = (maxAgg._max.orderIndex ?? 0) + 10;
    }

    const question = await tx.question.create({
      data: {
        quizId,
        scenarioId: input.scenarioId ?? null,
        questionText: input.questionText,
        type: "SINGLE_CHOICE",
        orderIndex,
        points: input.points,
        explanation: input.explanation ?? null,
        options: {
          create: input.options.map((opt, idx) => ({
            optionText: opt.optionText,
            isCorrect: opt.isCorrect,
            orderIndex: opt.orderIndex ?? idx,
          })),
        },
      },
    });

    await tx.quiz.update({
      where: { id: quizId },
      data: { updatedById: adminUserId },
    });

    return question.id;
  });

  return prisma.question.findUniqueOrThrow({
    where: { id: createdQuestionId },
    include: {
      options: { orderBy: [{ orderIndex: "asc" }, { id: "asc" }] },
      scenario: {
        select: { id: true, name: true, timeframe: true, difficulty: true },
      },
    },
  });
}

export async function updateQuestion(
  adminUserId: string,
  quizId: string,
  questionId: string,
  input: UpdateQuestionInput,
) {
  await prisma.$transaction(async (tx) => {
    const quiz = await lockQuizRow(tx, quizId);

    if (!quiz) {
      throw new NotFoundError("Quiz not found.");
    }

    if (quiz.status !== "DRAFT") {
      throw new ConflictError("Cannot modify questions of a non-DRAFT quiz.");
    }

    const existingQuestion = await tx.question.findFirst({
      where: { id: questionId, quizId },
      include: {
        _count: { select: { answers: true } },
      },
    });

    if (!existingQuestion) {
      throw new NotFoundError("Question not found in this quiz.");
    }

    if (input.scenarioId !== undefined && input.scenarioId !== null) {
      const scenario = await tx.marketScenario.findUnique({
        where: { id: input.scenarioId },
        select: { id: true },
      });
      if (!scenario) {
        throw new NotFoundError("Referenced MarketScenario not found.");
      }
    }

    if (input.options !== undefined) {
      if (existingQuestion._count.answers > 0) {
        throw new ConflictError(
          "Cannot replace options on a question that has recorded learner answers.",
        );
      }

      // Delete old options and create new 4 options cleanly to satisfy partial unique index
      await tx.option.deleteMany({
        where: { questionId },
      });

      await tx.option.createMany({
        data: input.options.map((opt, idx) => ({
          questionId,
          optionText: opt.optionText,
          isCorrect: opt.isCorrect,
          orderIndex: opt.orderIndex ?? idx,
        })),
      });
    }

    await tx.question.update({
      where: { id: questionId },
      data: {
        ...(input.questionText !== undefined ? { questionText: input.questionText } : {}),
        ...(input.points !== undefined ? { points: input.points } : {}),
        ...(input.orderIndex !== undefined ? { orderIndex: input.orderIndex } : {}),
        ...(input.explanation !== undefined ? { explanation: input.explanation } : {}),
        ...(input.scenarioId !== undefined ? { scenarioId: input.scenarioId } : {}),
      },
    });

    await tx.quiz.update({
      where: { id: quizId },
      data: { updatedById: adminUserId },
    });
  });

  return prisma.question.findUniqueOrThrow({
    where: { id: questionId },
    include: {
      options: { orderBy: [{ orderIndex: "asc" }, { id: "asc" }] },
      scenario: {
        select: { id: true, name: true, timeframe: true, difficulty: true },
      },
    },
  });
}

export async function reorderQuestions(
  adminUserId: string,
  quizId: string,
  questionIds: string[],
) {
  await prisma.$transaction(async (tx) => {
    const quiz = await lockQuizRow(tx, quizId);

    if (!quiz) {
      throw new NotFoundError("Quiz not found.");
    }

    if (quiz.status !== "DRAFT") {
      throw new ConflictError("Cannot reorder questions of a non-DRAFT quiz.");
    }

    const existingQuestions = await tx.question.findMany({
      where: { quizId },
      select: { id: true },
    });

    const existingIds = new Set(existingQuestions.map((q) => q.id));
    if (
      questionIds.length !== existingIds.size ||
      questionIds.some((id) => !existingIds.has(id))
    ) {
      throw new ValidationApiError("Invalid question ordering payload.", {
        questionIds: "questionIds must contain every question ID in this quiz exactly once.",
      });
    }

    // Two-phase update avoids unique constraint collisions on (quizId, orderIndex)
    for (let i = 0; i < questionIds.length; i++) {
      const qId = questionIds[i]!;
      await tx.question.update({
        where: { id: qId },
        data: { orderIndex: -(i + 1) },
      });
    }

    for (let i = 0; i < questionIds.length; i++) {
      const qId = questionIds[i]!;
      await tx.question.update({
        where: { id: qId },
        data: { orderIndex: (i + 1) * 10 },
      });
    }

    await tx.quiz.update({
      where: { id: quizId },
      data: { updatedById: adminUserId },
    });
  });

  return getQuizDetails(quizId);
}

export async function deleteQuestion(
  adminUserId: string,
  quizId: string,
  questionId: string,
) {
  await prisma.$transaction(async (tx) => {
    const quiz = await lockQuizRow(tx, quizId);

    if (!quiz) {
      throw new NotFoundError("Quiz not found.");
    }

    if (quiz.status !== "DRAFT") {
      throw new ConflictError("Cannot delete questions from a non-DRAFT quiz.");
    }

    const question = await tx.question.findFirst({
      where: { id: questionId, quizId },
      include: { _count: { select: { answers: true } } },
    });

    if (!question) {
      throw new NotFoundError("Question not found in this quiz.");
    }

    if (question._count.answers > 0) {
      throw new ConflictError("Cannot delete a question that has recorded answers.");
    }

    await tx.option.deleteMany({ where: { questionId } });
    await tx.question.delete({ where: { id: questionId } });

    await tx.quiz.update({
      where: { id: quizId },
      data: { updatedById: adminUserId },
    });
  });
}

/**
 * Returns a learner-safe preview of any quiz (including DRAFT) for admin preview.
 * Deliberately excludes `isCorrect` and `explanation`.
 */
export async function previewQuizAsLearner(quizId: string) {
  const quiz = await prisma.quiz.findUnique({
    where: { id: quizId },
    select: {
      id: true,
      lessonId: true,
      title: true,
      description: true,
      passingScore: true,
      timeLimitSeconds: true,
      xpReward: true,
      status: true,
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
  });

  if (!quiz) {
    throw new NotFoundError("Quiz not found.");
  }

  return quiz;
}
