import { Prisma, type ContentStatus } from "../generated/prisma/client.js";
import { prisma } from "../lib/prisma.js";
import { ConflictError, NotFoundError } from "../utils/apiError.js";
import { normalizeSlug } from "../utils/validation.js";
import type {
  ContentBlockInput,
} from "../validators/learning.validator.js";

export interface CreateLessonInput {
  title: string;
  slug?: string;
  summary?: string;
  durationMinutes?: number;
  orderIndex?: number;
}

export interface UpdateLessonInput {
  title?: string;
  slug?: string;
  summary?: string | null;
  durationMinutes?: number | null;
  orderIndex?: number;
}

export interface LessonListQuery {
  page?: number;
  limit?: number;
  status?: ContentStatus;
  search?: string;
  sortBy?: "orderIndex" | "title" | "createdAt" | "publishedAt";
  order?: "asc" | "desc";
}

export interface AdminLessonListItem {
  id: string;
  moduleId: string;
  title: string;
  slug: string;
  summary: string | null;
  durationMinutes: number | null;
  status: ContentStatus;
  orderIndex: number;
  publishedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  createdById: string;
  updatedById: string;
  contentBlockCount: number;
  scenarioCount: number;
}

export interface AdminLessonListResult {
  lessons: AdminLessonListItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

/**
 * Creates a new Lesson within a Module in DRAFT status.
 */
export async function createLesson(
  adminUserId: string,
  moduleId: string,
  input: CreateLessonInput,
) {
  const module = await prisma.module.findUnique({
    where: { id: moduleId },
  });

  if (!module) {
    throw new NotFoundError("Module not found.");
  }

  let slug = input.slug;

  if (slug) {
    const existing = await prisma.lesson.findUnique({
      where: {
        moduleId_slug: { moduleId, slug },
      },
    });
    if (existing) {
      throw new ConflictError("A lesson with this slug already exists in this module.");
    }
  } else {
    const baseSlug = normalizeSlug(input.title) || "lesson";
    slug = baseSlug;
    let suffix = 2;
    while (
      await prisma.lesson.findUnique({
        where: {
          moduleId_slug: { moduleId, slug },
        },
      })
    ) {
      slug = `${baseSlug}-${suffix}`;
      suffix++;
    }
  }

  let orderIndex = input.orderIndex;
  if (orderIndex === undefined) {
    const maxAgg = await prisma.lesson.aggregate({
      where: { moduleId },
      _max: { orderIndex: true },
    });
    orderIndex = maxAgg._max.orderIndex !== null ? maxAgg._max.orderIndex + 10 : 100;
  }

  const lesson = await prisma.lesson.create({
    data: {
      moduleId,
      title: input.title,
      slug,
      summary: input.summary ?? null,
      durationMinutes: input.durationMinutes ?? null,
      orderIndex,
      status: "DRAFT",
      createdById: adminUserId,
      updatedById: adminUserId,
    },
  });

  return lesson;
}

/**
 * Lists lessons within a Module with pagination, status filtering, and search.
 */
export async function listLessons(
  moduleId: string,
  query: LessonListQuery,
): Promise<AdminLessonListResult> {
  const module = await prisma.module.findUnique({
    where: { id: moduleId },
  });

  if (!module) {
    throw new NotFoundError("Module not found.");
  }

  const page = query.page ?? 1;
  const limit = query.limit ?? 20;
  const skip = (page - 1) * limit;

  const where: Prisma.LessonWhereInput = {
    moduleId,
  };

  if (query.status) {
    where.status = query.status;
  }

  if (query.search) {
    const search = query.search.trim();
    if (search.length > 0) {
      where.OR = [
        { title: { contains: search, mode: "insensitive" } },
        { summary: { contains: search, mode: "insensitive" } },
        { slug: { contains: search, mode: "insensitive" } },
      ];
    }
  }

  const sortBy = query.sortBy ?? "orderIndex";
  const order = query.order ?? "asc";

  const [lessons, total] = await Promise.all([
    prisma.lesson.findMany({
      where,
      skip,
      take: limit,
      orderBy: [{ [sortBy]: order }, { id: "asc" }],
      include: {
        _count: {
          select: {
            contentBlocks: true,
            scenarios: true,
          },
        },
      },
    }),
    prisma.lesson.count({ where }),
  ]);

  const items: AdminLessonListItem[] = lessons.map((l) => ({
    id: l.id,
    moduleId: l.moduleId,
    title: l.title,
    slug: l.slug,
    summary: l.summary,
    durationMinutes: l.durationMinutes,
    status: l.status,
    orderIndex: l.orderIndex,
    publishedAt: l.publishedAt,
    createdAt: l.createdAt,
    updatedAt: l.updatedAt,
    createdById: l.createdById,
    updatedById: l.updatedById,
    contentBlockCount: l._count.contentBlocks,
    scenarioCount: l._count.scenarios,
  }));

  return {
    lessons: items,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 1,
    },
  };
}

/**
 * Retrieves lesson details including content blocks and author profiles.
 */
export async function getLessonDetails(id: string) {
  const lesson = await prisma.lesson.findUnique({
    where: { id },
    include: {
      module: {
        select: {
          id: true,
          title: true,
          slug: true,
          status: true,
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
      contentBlocks: {
        orderBy: [{ orderIndex: "asc" }, { id: "asc" }],
        include: {
          scenario: {
            select: {
              id: true,
              name: true,
              timeframe: true,
              difficulty: true,
              _count: { select: { candles: true } },
            },
          },
        },
      },
      scenarios: {
        orderBy: { displayOrder: "asc" },
        include: {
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
    },
  });

  if (!lesson) {
    throw new NotFoundError("Lesson not found.");
  }

  return lesson;
}

/**
 * Updates lesson metadata. Enforces the unpublish-before-edit rule.
 */
export async function updateLesson(
  adminUserId: string,
  id: string,
  input: UpdateLessonInput,
) {
  const existing = await prisma.lesson.findUnique({
    where: { id },
  });

  if (!existing) {
    throw new NotFoundError("Lesson not found.");
  }

  if (existing.status === "PUBLISHED") {
    throw new ConflictError(
      "Lesson is published. Unpublish to draft before editing metadata.",
    );
  }

  if (input.slug !== undefined && input.slug !== existing.slug) {
    const duplicate = await prisma.lesson.findUnique({
      where: {
        moduleId_slug: {
          moduleId: existing.moduleId,
          slug: input.slug,
        },
      },
    });
    if (duplicate && duplicate.id !== id) {
      throw new ConflictError("A lesson with this slug already exists in this module.");
    }
  }

  const updated = await prisma.lesson.update({
    where: { id },
    data: {
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.slug !== undefined ? { slug: input.slug } : {}),
      ...(input.summary !== undefined ? { summary: input.summary } : {}),
      ...(input.durationMinutes !== undefined
        ? { durationMinutes: input.durationMinutes }
        : {}),
      ...(input.orderIndex !== undefined ? { orderIndex: input.orderIndex } : {}),
      updatedById: adminUserId,
    },
  });

  return updated;
}

/**
 * Publishes a Lesson.
 * Enforces:
 * 1. Parent Module must be PUBLISHED.
 * 2. Lesson must not be ARCHIVED.
 * 3. Lesson must have >= 1 content block.
 * 4. Any SCENARIO block must reference an existing MarketScenario with >= 1 ScenarioCandle.
 */
export async function publishLesson(adminUserId: string, id: string) {
  const lesson = await prisma.lesson.findUnique({
    where: { id },
    include: {
      module: true,
      contentBlocks: {
        include: {
          scenario: {
            include: {
              _count: { select: { candles: true } },
            },
          },
        },
      },
    },
  });

  if (!lesson) {
    throw new NotFoundError("Lesson not found.");
  }

  if (lesson.status === "ARCHIVED") {
    throw new ConflictError("Archived lesson cannot be published.");
  }

  if (lesson.status === "PUBLISHED") {
    throw new ConflictError("Lesson is already published.");
  }

  if (lesson.module.status !== "PUBLISHED") {
    throw new ConflictError(
      "Cannot publish lesson: parent module is not published. Publish the module first.",
    );
  }

  if (lesson.contentBlocks.length === 0) {
    throw new ConflictError(
      `Lesson "${lesson.title}" cannot be published: must contain at least one content block.`,
    );
  }

  for (const block of lesson.contentBlocks) {
    if (block.type === "SCENARIO") {
      if (!block.scenario) {
        throw new ConflictError(
          `Lesson "${lesson.title}" cannot be published: scenario reference is missing.`,
        );
      }
      if (block.scenario._count.candles === 0) {
        throw new ConflictError(
          `Lesson "${lesson.title}" cannot be published: scenario "${block.scenario.name}" must contain at least one candle.`,
        );
      }
    }
  }

  const now = new Date();
  const updated = await prisma.lesson.update({
    where: { id },
    data: {
      status: "PUBLISHED",
      publishedAt: now,
      updatedById: adminUserId,
    },
  });

  return updated;
}

/**
 * Unpublishes a Lesson back to DRAFT.
 * Preserves learner progress.
 */
export async function unpublishLesson(adminUserId: string, id: string) {
  const lesson = await prisma.lesson.findUnique({
    where: { id },
  });

  if (!lesson) {
    throw new NotFoundError("Lesson not found.");
  }

  if (lesson.status !== "PUBLISHED") {
    throw new ConflictError("Only published lessons can be unpublished.");
  }

  const updated = await prisma.lesson.update({
    where: { id },
    data: {
      status: "DRAFT",
      updatedById: adminUserId,
    },
  });

  return updated;
}

/**
 * Archives a Lesson.
 * Preserves learner progress.
 */
export async function archiveLesson(adminUserId: string, id: string) {
  const lesson = await prisma.lesson.findUnique({
    where: { id },
  });

  if (!lesson) {
    throw new NotFoundError("Lesson not found.");
  }

  if (lesson.status === "ARCHIVED") {
    throw new ConflictError("Lesson is already archived.");
  }

  const updated = await prisma.lesson.update({
    where: { id },
    data: {
      status: "ARCHIVED",
      updatedById: adminUserId,
    },
  });

  return updated;
}

/**
 * Deletes a lesson if it has no learner progress and is not published.
 */
export async function deleteLesson(id: string) {
  const lesson = await prisma.lesson.findUnique({
    where: { id },
    include: {
      _count: {
        select: {
          progress: true,
          quizzes: true,
        },
      },
    },
  });

  if (!lesson) {
    throw new NotFoundError("Lesson not found.");
  }

  if (lesson.status === "PUBLISHED") {
    throw new ConflictError(
      "Cannot delete a published lesson. Unpublish or archive it first.",
    );
  }

  if (lesson._count.progress > 0) {
    throw new ConflictError(
      "Cannot delete lesson: learner progress records exist. Archive the lesson instead.",
    );
  }

  if (lesson._count.quizzes > 0) {
    throw new ConflictError(
      "Cannot delete lesson: associated quizzes exist. Remove quizzes first.",
    );
  }

  return await prisma.$transaction(async (tx) => {
    // Delete content blocks and scenario links first (or cascade)
    await tx.lessonContentBlock.deleteMany({
      where: { lessonId: id },
    });
    await tx.lessonScenario.deleteMany({
      where: { lessonId: id },
    });
    await tx.lesson.delete({
      where: { id },
    });

    return { id };
  });
}

/* -------------------------------------------------------------------------- */
/* Content Block Management                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Validates that all scenario IDs in block inputs exist and have at least one candle.
 * Returns distinct scenario IDs.
 */
async function validateScenariosForBlocks(blocks: ContentBlockInput[]): Promise<string[]> {
  const scenarioIds = [
    ...new Set(
      blocks
        .filter((b) => b.type === "SCENARIO" && b.scenarioId)
        .map((b) => b.scenarioId as string),
    ),
  ];

  if (scenarioIds.length > 0) {
    const scenarios = await prisma.marketScenario.findMany({
      where: { id: { in: scenarioIds } },
      include: {
        _count: { select: { candles: true } },
      },
    });

    const scenarioMap = new Map(scenarios.map((s) => [s.id, s]));

    for (const sid of scenarioIds) {
      const scen = scenarioMap.get(sid);
      if (!scen) {
        throw new NotFoundError(`Market scenario with ID "${sid}" does not exist.`);
      }
      if (scen._count.candles === 0) {
        throw new ConflictError(
          `Market scenario "${scen.name}" must contain at least one candle to be used in a lesson block.`,
        );
      }
    }
  }

  return scenarioIds;
}

/**
 * Synchronizes LessonScenario records within a transaction.
 */
async function syncLessonScenarios(
  tx: Prisma.TransactionClient,
  lessonId: string,
  scenarioIds: string[],
) {
  // Delete scenarios no longer referenced
  await tx.lessonScenario.deleteMany({
    where: {
      lessonId,
      scenarioId: { notIn: scenarioIds },
    },
  });

  // Upsert referenced scenarios
  for (let i = 0; i < scenarioIds.length; i++) {
    const scenarioId = scenarioIds[i];
    if (!scenarioId) continue;
    await tx.lessonScenario.upsert({
      where: {
        lessonId_scenarioId: { lessonId, scenarioId },
      },
      create: {
        lessonId,
        scenarioId,
        displayOrder: (i + 1) * 10,
      },
      update: {
        displayOrder: (i + 1) * 10,
      },
    });
  }
}

/**
 * Lists all content blocks for a lesson in deterministic order.
 */
export async function getLessonBlocks(lessonId: string) {
  const lesson = await prisma.lesson.findUnique({
    where: { id: lessonId },
  });

  if (!lesson) {
    throw new NotFoundError("Lesson not found.");
  }

  const blocks = await prisma.lessonContentBlock.findMany({
    where: { lessonId },
    orderBy: [{ orderIndex: "asc" }, { id: "asc" }],
    include: {
      scenario: {
        select: {
          id: true,
          name: true,
          timeframe: true,
          difficulty: true,
          _count: { select: { candles: true } },
        },
      },
    },
  });

  return blocks;
}

/**
 * Adds a single content block to a lesson.
 * Enforces unpublish-before-edit rule on published lessons.
 */
export async function addContentBlock(
  adminUserId: string,
  lessonId: string,
  input: ContentBlockInput,
) {
  const lesson = await prisma.lesson.findUnique({
    where: { id: lessonId },
  });

  if (!lesson) {
    throw new NotFoundError("Lesson not found.");
  }

  if (lesson.status === "PUBLISHED") {
    throw new ConflictError(
      "Lesson is published. Unpublish to draft before modifying content blocks.",
    );
  }

  if (input.type === "SCENARIO" && input.scenarioId) {
    await validateScenariosForBlocks([input]);
  }

  return await prisma.$transaction(async (tx) => {
    const block = await tx.lessonContentBlock.create({
      data: {
        lessonId,
        type: input.type,
        orderIndex: input.orderIndex,
        markdownContent: input.markdownContent ?? null,
        config: input.config ? (input.config as Prisma.InputJsonValue) : Prisma.JsonNull,
        scenarioId: input.scenarioId ?? null,
      },
      include: {
        scenario: {
          select: {
            id: true,
            name: true,
            timeframe: true,
            difficulty: true,
            _count: { select: { candles: true } },
          },
        },
      },
    });

    if (input.type === "SCENARIO" && input.scenarioId) {
      // Synchronize LessonScenario link
      await tx.lessonScenario.upsert({
        where: {
          lessonId_scenarioId: {
            lessonId,
            scenarioId: input.scenarioId,
          },
        },
        create: {
          lessonId,
          scenarioId: input.scenarioId,
          displayOrder: input.orderIndex,
        },
        update: {
          displayOrder: input.orderIndex,
        },
      });
    }

    await tx.lesson.update({
      where: { id: lessonId },
      data: { updatedById: adminUserId },
    });

    return block;
  });
}

/**
 * Updates an individual content block.
 * Enforces unpublish-before-edit rule.
 */
export async function updateContentBlock(
  adminUserId: string,
  lessonId: string,
  blockId: string,
  input: ContentBlockInput,
) {
  const lesson = await prisma.lesson.findUnique({
    where: { id: lessonId },
  });

  if (!lesson) {
    throw new NotFoundError("Lesson not found.");
  }

  if (lesson.status === "PUBLISHED") {
    throw new ConflictError(
      "Lesson is published. Unpublish to draft before modifying content blocks.",
    );
  }

  const existingBlock = await prisma.lessonContentBlock.findFirst({
    where: { id: blockId, lessonId },
  });

  if (!existingBlock) {
    throw new NotFoundError("Content block not found in this lesson.");
  }

  if (input.type === "SCENARIO" && input.scenarioId) {
    await validateScenariosForBlocks([input]);
  }

  return await prisma.$transaction(async (tx) => {
    const updatedBlock = await tx.lessonContentBlock.update({
      where: { id: blockId },
      data: {
        type: input.type,
        orderIndex: input.orderIndex,
        markdownContent: input.markdownContent ?? null,
        config: input.config ? (input.config as Prisma.InputJsonValue) : Prisma.JsonNull,
        scenarioId: input.scenarioId ?? null,
      },
      include: {
        scenario: {
          select: {
            id: true,
            name: true,
            timeframe: true,
            difficulty: true,
            _count: { select: { candles: true } },
          },
        },
      },
    });

    // Re-synchronize all LessonScenarios for this lesson
    const remainingScenarioBlocks = await tx.lessonContentBlock.findMany({
      where: { lessonId, type: "SCENARIO", scenarioId: { not: null } },
      select: { scenarioId: true },
    });
    const distinctScenarioIds = [
      ...new Set(
        remainingScenarioBlocks.map((b) => b.scenarioId).filter(Boolean) as string[],
      ),
    ];

    await syncLessonScenarios(tx, lessonId, distinctScenarioIds);

    await tx.lesson.update({
      where: { id: lessonId },
      data: { updatedById: adminUserId },
    });

    return updatedBlock;
  });
}

/**
 * Deletes a single content block from a lesson.
 * Enforces unpublish-before-edit rule.
 */
export async function deleteContentBlock(
  adminUserId: string,
  lessonId: string,
  blockId: string,
) {
  const lesson = await prisma.lesson.findUnique({
    where: { id: lessonId },
  });

  if (!lesson) {
    throw new NotFoundError("Lesson not found.");
  }

  if (lesson.status === "PUBLISHED") {
    throw new ConflictError(
      "Lesson is published. Unpublish to draft before modifying content blocks.",
    );
  }

  const existingBlock = await prisma.lessonContentBlock.findFirst({
    where: { id: blockId, lessonId },
  });

  if (!existingBlock) {
    throw new NotFoundError("Content block not found in this lesson.");
  }

  return await prisma.$transaction(async (tx) => {
    await tx.lessonContentBlock.delete({
      where: { id: blockId },
    });

    // Re-synchronize LessonScenario links
    const remainingScenarioBlocks = await tx.lessonContentBlock.findMany({
      where: { lessonId, type: "SCENARIO", scenarioId: { not: null } },
      select: { scenarioId: true },
    });
    const distinctScenarioIds = [
      ...new Set(
        remainingScenarioBlocks.map((b) => b.scenarioId).filter(Boolean) as string[],
      ),
    ];

    await syncLessonScenarios(tx, lessonId, distinctScenarioIds);

    await tx.lesson.update({
      where: { id: lessonId },
      data: { updatedById: adminUserId },
    });

    return { id: blockId };
  });
}

/**
 * Atomically replaces the entire content block sequence for a lesson.
 * Enforces unpublish-before-edit rule.
 * Ensures transactional all-or-nothing atomicity and synchronizes LessonScenario links.
 */
export async function batchReplaceContentBlocks(
  adminUserId: string,
  lessonId: string,
  blocks: ContentBlockInput[],
) {
  const lesson = await prisma.lesson.findUnique({
    where: { id: lessonId },
  });

  if (!lesson) {
    throw new NotFoundError("Lesson not found.");
  }

  if (lesson.status === "PUBLISHED") {
    throw new ConflictError(
      "Lesson is published. Unpublish to draft before replacing content blocks.",
    );
  }

  // Validate all scenario references upfront before starting transaction
  const referencedScenarioIds = await validateScenariosForBlocks(blocks);

  return await prisma.$transaction(async (tx) => {
    // 1. Delete all existing content blocks for this lesson
    await tx.lessonContentBlock.deleteMany({
      where: { lessonId },
    });

    // 2. Insert new blocks with deterministic orderIndex
    // If orderIndex in submitted blocks is uniform or duplicate, ensure spacing
    const createdBlocks = [];
    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i];
      if (!b) continue;
      const assignedOrderIndex =
        b.orderIndex !== undefined && b.orderIndex >= 0 ? b.orderIndex : (i + 1) * 10;

      const created = await tx.lessonContentBlock.create({
        data: {
          ...(b.id ? { id: b.id } : {}),
          lessonId,
          type: b.type,
          orderIndex: assignedOrderIndex,
          markdownContent: b.markdownContent ?? null,
          config: b.config ? (b.config as Prisma.InputJsonValue) : Prisma.JsonNull,
          scenarioId: b.scenarioId ?? null,
        },
        include: {
          scenario: {
            select: {
              id: true,
              name: true,
              timeframe: true,
              difficulty: true,
              _count: { select: { candles: true } },
            },
          },
        },
      });
      createdBlocks.push(created);
    }

    // 3. Synchronize LessonScenario links
    await syncLessonScenarios(tx, lessonId, referencedScenarioIds);

    // 4. Update lesson updatedById and timestamp
    await tx.lesson.update({
      where: { id: lessonId },
      data: { updatedById: adminUserId },
    });

    return createdBlocks;
  });
}
