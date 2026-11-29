import { Prisma } from "../generated/prisma/client.js";
import { prisma } from "../lib/prisma.js";
import { NotFoundError } from "../utils/apiError.js";
import type {
  ContentBlockConfig,
  ContentBlockType,
} from "../validators/learning.validator.js";

/* -------------------------------------------------------------------------- */
/* DTO Interfaces for Learner Content                                         */
/* -------------------------------------------------------------------------- */

export interface LearnerCatalogueQuery {
  page?: number;
  limit?: number;
  search?: string;
  sortBy?: "orderIndex" | "title" | "createdAt" | "publishedAt";
  order?: "asc" | "desc";
}

export interface LearnerModuleSummary {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  orderIndex: number;
  publishedAt: Date;
  lessonCount: number;
  completedLessonCount?: number | undefined;
}

export interface LearnerCatalogueResult {
  modules: LearnerModuleSummary[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface LearnerLessonSummary {
  id: string;
  slug: string;
  title: string;
  summary: string | null;
  durationMinutes: number | null;
  orderIndex: number;
  isCompleted?: boolean | undefined;
}

export interface LearnerModuleDetail {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  orderIndex: number;
  publishedAt: Date;
  lessons: LearnerLessonSummary[];
  totalLessons: number;
  completedLessons?: number | undefined;
}

export interface LearnerContentBlock {
  id: string;
  type: ContentBlockType;
  orderIndex: number;
  markdownContent: string | null;
  config: ContentBlockConfig | null;
  scenarioId: string | null;
}

export interface LearnerLessonDetail {
  id: string;
  slug: string;
  title: string;
  summary: string | null;
  durationMinutes: number | null;
  orderIndex: number;
  module: {
    id: string;
    slug: string;
    title: string;
  };
  contentBlocks: LearnerContentBlock[];
  isCompleted?: boolean | undefined;
}

/* -------------------------------------------------------------------------- */
/* Domain Operations                                                          */
/* -------------------------------------------------------------------------- */

/**
 * Retrieves the published module catalogue for learners.
 * Excludes DRAFT and ARCHIVED modules.
 * Accurately counts only PUBLISHED child lessons.
 * If userId is provided, attaches completedLessonCount.
 */
export async function getCatalogue(
  query: LearnerCatalogueQuery,
  userId?: string,
): Promise<LearnerCatalogueResult> {
  const page = query.page ?? 1;
  const limit = query.limit ?? 20;
  const skip = (page - 1) * limit;

  const where: Prisma.ModuleWhereInput = {
    status: "PUBLISHED",
  };

  if (query.search) {
    const search = query.search.trim();
    if (search.length > 0) {
      where.OR = [
        { title: { contains: search, mode: "insensitive" } },
        { description: { contains: search, mode: "insensitive" } },
        { slug: { contains: search, mode: "insensitive" } },
      ];
    }
  }

  const sortBy = query.sortBy ?? "orderIndex";
  const order = query.order ?? "asc";

  const [modules, total] = await Promise.all([
    prisma.module.findMany({
      where,
      skip,
      take: limit,
      orderBy: [{ [sortBy]: order }, { id: "asc" }],
      select: {
        id: true,
        slug: true,
        title: true,
        description: true,
        orderIndex: true,
        publishedAt: true,
        lessons: {
          where: { status: "PUBLISHED" },
          select: { id: true },
        },
      },
    }),
    prisma.module.count({ where }),
  ]);

  // If authenticated, collect user progress across these published lessons
  const completedLessonIds = new Set<string>();
  if (userId) {
    const allPublishedLessonIds = modules.flatMap((m) => m.lessons.map((l) => l.id));
    if (allPublishedLessonIds.length > 0) {
      const progress = await prisma.lessonProgress.findMany({
        where: {
          userId,
          lessonId: { in: allPublishedLessonIds },
          status: "COMPLETED",
        },
        select: { lessonId: true },
      });
      for (const p of progress) {
        completedLessonIds.add(p.lessonId);
      }
    }
  }

  const items: LearnerModuleSummary[] = modules.map((m) => {
    const lessonCount = m.lessons.length;
    const completedCount = userId
      ? m.lessons.filter((l) => completedLessonIds.has(l.id)).length
      : undefined;

    return {
      id: m.id,
      slug: m.slug,
      title: m.title,
      description: m.description,
      orderIndex: m.orderIndex,
      publishedAt: m.publishedAt ?? new Date(),
      lessonCount,
      ...(userId !== undefined ? { completedLessonCount: completedCount } : {}),
    };
  });

  return {
    modules: items,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 1,
    },
  };
}

/**
 * Retrieves published module details by ID or slug.
 * Returns only PUBLISHED child lessons in deterministic order [orderIndex ASC, id ASC].
 * If userId is provided, attaches isCompleted for each lesson.
 */
export async function getModuleDetail(
  idOrSlug: string,
  userId?: string,
): Promise<LearnerModuleDetail> {
  // Support lookup by UUID or slug
  const isUuid =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      idOrSlug,
    );

  const module = await prisma.module.findFirst({
    where: {
      status: "PUBLISHED",
      ...(isUuid ? { OR: [{ id: idOrSlug }, { slug: idOrSlug }] } : { slug: idOrSlug }),
    },
    select: {
      id: true,
      slug: true,
      title: true,
      description: true,
      orderIndex: true,
      publishedAt: true,
      lessons: {
        where: { status: "PUBLISHED" },
        orderBy: [{ orderIndex: "asc" }, { id: "asc" }],
        select: {
          id: true,
          slug: true,
          title: true,
          summary: true,
          durationMinutes: true,
          orderIndex: true,
        },
      },
    },
  });

  if (!module) {
    throw new NotFoundError("Module not found.");
  }

  const completedLessonIds = new Set<string>();
  if (userId && module.lessons.length > 0) {
    const lessonIds = module.lessons.map((l) => l.id);
    const progress = await prisma.lessonProgress.findMany({
      where: {
        userId,
        lessonId: { in: lessonIds },
        status: "COMPLETED",
      },
      select: { lessonId: true },
    });
    for (const p of progress) {
      completedLessonIds.add(p.lessonId);
    }
  }

  const lessons: LearnerLessonSummary[] = module.lessons.map((l) => ({
    id: l.id,
    slug: l.slug,
    title: l.title,
    summary: l.summary,
    durationMinutes: l.durationMinutes,
    orderIndex: l.orderIndex,
    ...(userId !== undefined ? { isCompleted: completedLessonIds.has(l.id) } : {}),
  }));

  return {
    id: module.id,
    slug: module.slug,
    title: module.title,
    description: module.description,
    orderIndex: module.orderIndex,
    publishedAt: module.publishedAt ?? new Date(),
    lessons,
    totalLessons: lessons.length,
    ...(userId !== undefined ? { completedLessons: completedLessonIds.size } : {}),
  };
}

/**
 * Retrieves published lesson detail and ordered content blocks.
 * Enforces mandatory invariant: Lesson.status = PUBLISHED AND Module.status = PUBLISHED.
 */
export async function getLessonDetail(
  lessonId: string,
  userId?: string,
): Promise<LearnerLessonDetail> {
  const lesson = await prisma.lesson.findFirst({
    where: {
      id: lessonId,
      status: "PUBLISHED",
      module: { status: "PUBLISHED" },
    },
    select: {
      id: true,
      slug: true,
      title: true,
      summary: true,
      durationMinutes: true,
      orderIndex: true,
      module: {
        select: {
          id: true,
          slug: true,
          title: true,
        },
      },
      contentBlocks: {
        orderBy: [{ orderIndex: "asc" }, { id: "asc" }],
        select: {
          id: true,
          type: true,
          orderIndex: true,
          markdownContent: true,
          config: true,
          scenarioId: true,
        },
      },
    },
  });

  if (!lesson) {
    throw new NotFoundError("Lesson not found.");
  }

  let isCompleted: boolean | undefined = undefined;
  if (userId) {
    const progress = await prisma.lessonProgress.findUnique({
      where: {
        userId_lessonId: { userId, lessonId },
      },
      select: { status: true },
    });
    isCompleted = progress?.status === "COMPLETED";
  }

  const contentBlocks: LearnerContentBlock[] = lesson.contentBlocks.map((b) => ({
    id: b.id,
    type: b.type,
    orderIndex: b.orderIndex,
    markdownContent: b.markdownContent,
    config: b.config as ContentBlockConfig | null,
    scenarioId: b.scenarioId,
  }));

  return {
    id: lesson.id,
    slug: lesson.slug,
    title: lesson.title,
    summary: lesson.summary,
    durationMinutes: lesson.durationMinutes,
    orderIndex: lesson.orderIndex,
    module: lesson.module,
    contentBlocks,
    ...(userId !== undefined ? { isCompleted } : {}),
  };
}
