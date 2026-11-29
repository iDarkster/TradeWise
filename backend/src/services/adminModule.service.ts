import { Prisma, type ContentStatus } from "../generated/prisma/client.js";
import { prisma } from "../lib/prisma.js";
import { ConflictError, NotFoundError } from "../utils/apiError.js";
import { normalizeSlug } from "../utils/validation.js";

export interface CreateModuleInput {
  title: string;
  slug?: string;
  description?: string;
  orderIndex?: number;
}

export interface UpdateModuleInput {
  title?: string;
  slug?: string;
  description?: string | null;
  orderIndex?: number;
}

export interface PublishModuleInput {
  initialLessonIds?: string[];
}

export interface ModuleListQuery {
  page?: number;
  limit?: number;
  status?: ContentStatus;
  search?: string;
  sortBy?: "orderIndex" | "title" | "createdAt" | "publishedAt";
  order?: "asc" | "desc";
}

export interface AdminModuleListItem {
  id: string;
  title: string;
  slug: string;
  description: string | null;
  status: ContentStatus;
  orderIndex: number;
  publishedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  createdById: string;
  updatedById: string;
  lessonCount: number;
}

export interface AdminModuleListResult {
  modules: AdminModuleListItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

/**
 * Creates a new learning module in DRAFT status.
 */
export async function createModule(
  adminUserId: string,
  input: CreateModuleInput,
) {
  let slug = input.slug;

  if (slug) {
    const existing = await prisma.module.findUnique({
      where: { slug },
    });
    if (existing) {
      throw new ConflictError("A module with this slug already exists.");
    }
  } else {
    const baseSlug = normalizeSlug(input.title) || "module";
    slug = baseSlug;
    let suffix = 2;
    while (await prisma.module.findUnique({ where: { slug } })) {
      slug = `${baseSlug}-${suffix}`;
      suffix++;
    }
  }

  let orderIndex = input.orderIndex;
  if (orderIndex === undefined) {
    const maxAgg = await prisma.module.aggregate({
      _max: { orderIndex: true },
    });
    orderIndex = maxAgg._max.orderIndex !== null ? maxAgg._max.orderIndex + 10 : 100;
  }

  const module = await prisma.module.create({
    data: {
      title: input.title,
      slug,
      description: input.description ?? null,
      orderIndex,
      status: "DRAFT",
      createdById: adminUserId,
      updatedById: adminUserId,
    },
  });

  return module;
}

/**
 * Lists modules with pagination, status filtering, and search.
 */
export async function listModules(
  query: ModuleListQuery,
): Promise<AdminModuleListResult> {
  const page = query.page ?? 1;
  const limit = query.limit ?? 20;
  const skip = (page - 1) * limit;

  const where: Prisma.ModuleWhereInput = {};

  if (query.status) {
    where.status = query.status;
  }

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
      include: {
        _count: {
          select: { lessons: true },
        },
      },
    }),
    prisma.module.count({ where }),
  ]);

  const items: AdminModuleListItem[] = modules.map((m) => ({
    id: m.id,
    title: m.title,
    slug: m.slug,
    description: m.description,
    status: m.status,
    orderIndex: m.orderIndex,
    publishedAt: m.publishedAt,
    createdAt: m.createdAt,
    updatedAt: m.updatedAt,
    createdById: m.createdById,
    updatedById: m.updatedById,
    lessonCount: m._count.lessons,
  }));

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
 * Retrieves module details including author/editor profiles and child lessons.
 */
export async function getModuleDetails(id: string) {
  const module = await prisma.module.findUnique({
    where: { id },
    include: {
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
      lessons: {
        orderBy: [{ orderIndex: "asc" }, { id: "asc" }],
        select: {
          id: true,
          title: true,
          slug: true,
          status: true,
          orderIndex: true,
          durationMinutes: true,
          summary: true,
          publishedAt: true,
          createdAt: true,
          updatedAt: true,
        },
      },
    },
  });

  if (!module) {
    throw new NotFoundError("Module not found.");
  }

  return module;
}

/**
 * Updates module metadata. Enforces the unpublish-before-edit rule.
 */
export async function updateModule(
  adminUserId: string,
  id: string,
  input: UpdateModuleInput,
) {
  const existing = await prisma.module.findUnique({
    where: { id },
  });

  if (!existing) {
    throw new NotFoundError("Module not found.");
  }

  if (existing.status === "PUBLISHED") {
    throw new ConflictError(
      "Module is published. Unpublish to draft before editing.",
    );
  }

  if (input.slug !== undefined && input.slug !== existing.slug) {
    const duplicate = await prisma.module.findUnique({
      where: { slug: input.slug },
    });
    if (duplicate && duplicate.id !== id) {
      throw new ConflictError("A module with this slug already exists.");
    }
  }

  const updated = await prisma.module.update({
    where: { id },
    data: {
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.slug !== undefined ? { slug: input.slug } : {}),
      ...(input.description !== undefined
        ? { description: input.description }
        : {}),
      ...(input.orderIndex !== undefined
        ? { orderIndex: input.orderIndex }
        : {}),
      updatedById: adminUserId,
    },
  });

  return updated;
}

/**
 * Publishes a module following strict publishing conditions.
 */
export async function publishModule(
  adminUserId: string,
  id: string,
  input: PublishModuleInput = {},
) {
  const module = await prisma.module.findUnique({
    where: { id },
    include: {
      lessons: {
        include: {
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
      },
    },
  });

  if (!module) {
    throw new NotFoundError("Module not found.");
  }

  if (module.status === "ARCHIVED") {
    throw new ConflictError("Archived module cannot be published.");
  }

  if (module.status === "PUBLISHED") {
    throw new ConflictError("Module is already published.");
  }

  const existingPublishedLessons = module.lessons.filter(
    (l) => l.status === "PUBLISHED",
  );

  const initialLessonIds = input.initialLessonIds;

  // Initial publishing gate: If module has 0 published lessons, initialLessonIds is required
  if (existingPublishedLessons.length === 0) {
    if (!initialLessonIds || initialLessonIds.length === 0) {
      throw new ConflictError(
        "Initial publishing requires at least one lesson to be published. Provide initialLessonIds.",
      );
    }
  }

  const lessonsToPublish: string[] = [];

  if (initialLessonIds && initialLessonIds.length > 0) {
    const lessonMap = new Map(module.lessons.map((l) => [l.id, l]));

    for (const lessonId of initialLessonIds) {
      const lesson = lessonMap.get(lessonId);
      if (!lesson) {
        throw new ConflictError(
          `Lesson "${lessonId}" does not belong to this module.`,
        );
      }

      if (lesson.status === "ARCHIVED") {
        throw new ConflictError(
          `Lesson "${lesson.title}" is archived and cannot be published.`,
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

      lessonsToPublish.push(lesson.id);
    }
  }

  return await prisma.$transaction(async (tx) => {
    const now = new Date();

    if (lessonsToPublish.length > 0) {
      await tx.lesson.updateMany({
        where: { id: { in: lessonsToPublish } },
        data: {
          status: "PUBLISHED",
          publishedAt: now,
          updatedById: adminUserId,
        },
      });
    }

    const updatedModule = await tx.module.update({
      where: { id },
      data: {
        status: "PUBLISHED",
        publishedAt: now,
        updatedById: adminUserId,
      },
    });

    return updatedModule;
  });
}

/**
 * Unpublishes a module. Child lessons keep their individual internal status.
 */
export async function unpublishModule(adminUserId: string, id: string) {
  const module = await prisma.module.findUnique({
    where: { id },
  });

  if (!module) {
    throw new NotFoundError("Module not found.");
  }

  if (module.status !== "PUBLISHED") {
    throw new ConflictError("Only published modules can be unpublished.");
  }

  const updated = await prisma.module.update({
    where: { id },
    data: {
      status: "DRAFT",
      updatedById: adminUserId,
    },
  });

  return updated;
}

/**
 * Atomically archives a module and all its non-archived child lessons.
 */
export async function archiveModule(adminUserId: string, id: string) {
  const module = await prisma.module.findUnique({
    where: { id },
  });

  if (!module) {
    throw new NotFoundError("Module not found.");
  }

  if (module.status === "ARCHIVED") {
    throw new ConflictError("Module is already archived.");
  }

  return await prisma.$transaction(async (tx) => {
    await tx.lesson.updateMany({
      where: { moduleId: id, status: { not: "ARCHIVED" } },
      data: {
        status: "ARCHIVED",
        updatedById: adminUserId,
      },
    });

    const archivedModule = await tx.module.update({
      where: { id },
      data: {
        status: "ARCHIVED",
        updatedById: adminUserId,
      },
    });

    return archivedModule;
  });
}

/**
 * Deletes a module if it has no child lessons and is not published.
 */
export async function deleteModule(id: string) {
  const module = await prisma.module.findUnique({
    where: { id },
    include: {
      _count: { select: { lessons: true } },
    },
  });

  if (!module) {
    throw new NotFoundError("Module not found.");
  }

  if (module.status === "PUBLISHED") {
    throw new ConflictError(
      "Cannot delete a published module. Unpublish or archive it first.",
    );
  }

  if (module._count.lessons > 0) {
    throw new ConflictError(
      "Cannot delete module: it contains lessons. Remove or delete child lessons first.",
    );
  }

  await prisma.module.delete({
    where: { id },
  });

  return { id };
}
