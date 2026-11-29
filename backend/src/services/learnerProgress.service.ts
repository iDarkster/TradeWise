import { type LessonProgressStatus } from "../generated/prisma/client.js";
import { prisma } from "../lib/prisma.js";
import { NotFoundError } from "../utils/apiError.js";

/* -------------------------------------------------------------------------- */
/* DTO Interfaces for Learner Progress                                        */
/* -------------------------------------------------------------------------- */

export interface LessonProgressDto {
  lessonId: string;
  lessonTitle: string;
  lessonSlug: string;
  moduleId: string;
  moduleTitle: string;
  moduleSlug: string;
  status: LessonProgressStatus;
  completedAt: Date | null;
  updatedAt: Date;
}

export interface ModuleProgressSummary {
  moduleId: string;
  moduleTitle: string;
  moduleSlug: string;
  totalPublishedLessons: number;
  completedLessons: number;
  isCompleted: boolean;
}

export interface LearnerProgressOverview {
  modules: ModuleProgressSummary[];
  totalPublishedLessons: number;
  totalCompletedLessons: number;
  overallCompletionPercentage: number;
}

export interface ResumeLearningDto {
  lesson: {
    id: string;
    slug: string;
    title: string;
    orderIndex: number;
    durationMinutes: number | null;
  };
  module: {
    id: string;
    slug: string;
    title: string;
    orderIndex: number;
  };
  progressStatus: LessonProgressStatus;
}

/* -------------------------------------------------------------------------- */
/* Domain Operations                                                          */
/* -------------------------------------------------------------------------- */

/**
 * Marks a lesson as completed for the authenticated learner.
 * Enforces mandatory invariant: Lesson.status = PUBLISHED AND Module.status = PUBLISHED.
 * Operation is idempotent: repeated calls preserve the original completedAt timestamp.
 */
export async function completeLesson(
  userId: string,
  lessonId: string,
): Promise<LessonProgressDto> {
  const lesson = await prisma.lesson.findFirst({
    where: {
      id: lessonId,
      status: "PUBLISHED",
      module: { status: "PUBLISHED" },
    },
    include: {
      module: {
        select: {
          id: true,
          title: true,
          slug: true,
        },
      },
    },
  });

  if (!lesson) {
    throw new NotFoundError("Lesson not found or not currently published.");
  }

  const existingProgress = await prisma.lessonProgress.findUnique({
    where: {
      userId_lessonId: { userId, lessonId },
    },
  });

  const now = new Date();

  const progress = await prisma.lessonProgress.upsert({
    where: {
      userId_lessonId: { userId, lessonId },
    },
    create: {
      userId,
      lessonId,
      status: "COMPLETED",
      completedAt: now,
    },
    update: {
      status: "COMPLETED",
      // Preserve original completedAt if already completed; otherwise set to now
      completedAt: existingProgress?.completedAt ?? now,
    },
  });

  return {
    lessonId: lesson.id,
    lessonTitle: lesson.title,
    lessonSlug: lesson.slug,
    moduleId: lesson.module.id,
    moduleTitle: lesson.module.title,
    moduleSlug: lesson.module.slug,
    status: progress.status,
    completedAt: progress.completedAt,
    updatedAt: progress.updatedAt,
  };
}

/**
 * Retrieves progress for a specific lesson for the authenticated learner.
 * Enforces publication check: Lesson.status = PUBLISHED AND Module.status = PUBLISHED.
 * If no progress record exists yet, returns NOT_STARTED.
 */
export async function getLessonProgress(
  userId: string,
  lessonId: string,
): Promise<LessonProgressDto> {
  const lesson = await prisma.lesson.findFirst({
    where: {
      id: lessonId,
      status: "PUBLISHED",
      module: { status: "PUBLISHED" },
    },
    include: {
      module: {
        select: {
          id: true,
          title: true,
          slug: true,
        },
      },
    },
  });

  if (!lesson) {
    throw new NotFoundError("Lesson not found or not currently published.");
  }

  const progress = await prisma.lessonProgress.findUnique({
    where: {
      userId_lessonId: { userId, lessonId },
    },
  });

  return {
    lessonId: lesson.id,
    lessonTitle: lesson.title,
    lessonSlug: lesson.slug,
    moduleId: lesson.module.id,
    moduleTitle: lesson.module.title,
    moduleSlug: lesson.module.slug,
    status: progress?.status ?? "NOT_STARTED",
    completedAt: progress?.completedAt ?? null,
    updatedAt: progress?.updatedAt ?? lesson.updatedAt,
  };
}

/**
 * Retrieves an overview of progress across published modules for the authenticated learner.
 */
export async function getProgressOverview(
  userId: string,
): Promise<LearnerProgressOverview> {
  // Find all published modules with their published lessons
  const publishedModules = await prisma.module.findMany({
    where: { status: "PUBLISHED" },
    orderBy: [{ orderIndex: "asc" }, { id: "asc" }],
    select: {
      id: true,
      title: true,
      slug: true,
      lessons: {
        where: { status: "PUBLISHED" },
        select: { id: true },
      },
    },
  });

  const allPublishedLessonIds = publishedModules.flatMap((m) =>
    m.lessons.map((l) => l.id),
  );

  const completedLessonIds = new Set<string>();

  if (allPublishedLessonIds.length > 0) {
    const userProgress = await prisma.lessonProgress.findMany({
      where: {
        userId,
        lessonId: { in: allPublishedLessonIds },
        status: "COMPLETED",
      },
      select: { lessonId: true },
    });
    for (const p of userProgress) {
      completedLessonIds.add(p.lessonId);
    }
  }

  const moduleSummaries: ModuleProgressSummary[] = publishedModules.map((m) => {
    const total = m.lessons.length;
    const completed = m.lessons.filter((l) => completedLessonIds.has(l.id)).length;
    return {
      moduleId: m.id,
      moduleTitle: m.title,
      moduleSlug: m.slug,
      totalPublishedLessons: total,
      completedLessons: completed,
      isCompleted: total > 0 && completed === total,
    };
  });

  const totalPublishedLessons = allPublishedLessonIds.length;
  const totalCompletedLessons = completedLessonIds.size;
  const overallCompletionPercentage =
    totalPublishedLessons > 0
      ? Math.round((totalCompletedLessons / totalPublishedLessons) * 100)
      : 0;

  return {
    modules: moduleSummaries,
    totalPublishedLessons,
    totalCompletedLessons,
    overallCompletionPercentage,
  };
}

/**
 * Identifies the next relevant lesson for the learner to resume learning.
 * Strategy:
 * 1. Find the earliest published module [orderIndex ASC, id ASC] with incomplete published lessons.
 * 2. Within that module, find the first published lesson [orderIndex ASC, id ASC] not marked COMPLETED.
 * 3. If all published lessons are completed, returns null.
 * 4. Never returns draft, archived, or inaccessible lessons.
 */
export async function getResumeLesson(
  userId: string,
): Promise<ResumeLearningDto | null> {
  const publishedModules = await prisma.module.findMany({
    where: { status: "PUBLISHED" },
    orderBy: [{ orderIndex: "asc" }, { id: "asc" }],
    select: {
      id: true,
      title: true,
      slug: true,
      orderIndex: true,
      lessons: {
        where: { status: "PUBLISHED" },
        orderBy: [{ orderIndex: "asc" }, { id: "asc" }],
        select: {
          id: true,
          title: true,
          slug: true,
          orderIndex: true,
          durationMinutes: true,
        },
      },
    },
  });

  const allPublishedLessonIds = publishedModules.flatMap((m) =>
    m.lessons.map((l) => l.id),
  );

  if (allPublishedLessonIds.length === 0) {
    return null;
  }

  const userProgress = await prisma.lessonProgress.findMany({
    where: {
      userId,
      lessonId: { in: allPublishedLessonIds },
    },
    select: {
      lessonId: true,
      status: true,
    },
  });

  const progressMap = new Map(userProgress.map((p) => [p.lessonId, p.status]));

  // Find the first module with an incomplete lesson
  for (const mod of publishedModules) {
    for (const lesson of mod.lessons) {
      const status = progressMap.get(lesson.id) ?? "NOT_STARTED";
      if (status !== "COMPLETED") {
        return {
          lesson: {
            id: lesson.id,
            slug: lesson.slug,
            title: lesson.title,
            orderIndex: lesson.orderIndex,
            durationMinutes: lesson.durationMinutes,
          },
          module: {
            id: mod.id,
            slug: mod.slug,
            title: mod.title,
            orderIndex: mod.orderIndex,
          },
          progressStatus: status,
        };
      }
    }
  }

  // All published lessons completed!
  return null;
}
