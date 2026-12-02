import { Prisma } from "../generated/prisma/client.js";
import { prisma } from "../lib/prisma.js";
import { ConflictError, NotFoundError } from "../utils/apiError.js";
import type {
  CreateScenarioInput,
  ScenarioCandleInput,
  ScenarioDifficulty,
  UpdateScenarioInput,
} from "../validators/scenario.validator.js";

export interface ScenarioListQuery {
  page?: number | undefined;
  limit?: number | undefined;
  search?: string | undefined;
  difficulty?: ScenarioDifficulty | undefined;
  timeframe?: string | undefined;
}

function formatCandle(c: {
  id: string;
  scenarioId: string;
  sequenceIndex: number;
  timestamp: Date;
  open: Prisma.Decimal;
  high: Prisma.Decimal;
  low: Prisma.Decimal;
  close: Prisma.Decimal;
  volume: bigint;
}) {
  return {
    id: c.id,
    scenarioId: c.scenarioId,
    sequenceIndex: c.sequenceIndex,
    timestamp: c.timestamp,
    open: Number(c.open),
    high: Number(c.high),
    low: Number(c.low),
    close: Number(c.close),
    volume: Number(c.volume),
  };
}

export async function listScenarios(query: ScenarioListQuery) {
  const page = query.page ?? 1;
  const limit = query.limit ?? 20;
  const skip = (page - 1) * limit;

  const where: Prisma.MarketScenarioWhereInput = {};

  if (query.difficulty) {
    where.difficulty = query.difficulty;
  }

  if (query.timeframe) {
    where.timeframe = query.timeframe;
  }

  if (query.search) {
    const search = query.search.trim();
    if (search.length > 0) {
      where.OR = [
        { name: { contains: search, mode: "insensitive" } },
        { description: { contains: search, mode: "insensitive" } },
        { scenarioType: { contains: search, mode: "insensitive" } },
      ];
    }
  }

  const [scenarios, total] = await Promise.all([
    prisma.marketScenario.findMany({
      where,
      skip,
      take: limit,
      orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
      include: {
        _count: {
          select: {
            candles: true,
            contentBlocks: true,
            lessonLinks: true,
            questions: true,
          },
        },
      },
    }),
    prisma.marketScenario.count({ where }),
  ]);

  return {
    scenarios: scenarios.map((s) => ({
      id: s.id,
      name: s.name,
      description: s.description,
      scenarioType: s.scenarioType,
      difficulty: s.difficulty,
      generationType: s.generationType,
      timeframe: s.timeframe,
      createdAt: s.createdAt,
      updatedAt: s.updatedAt,
      candleCount: s._count.candles,
      referenceCount:
        s._count.contentBlocks + s._count.lessonLinks + s._count.questions,
    })),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 1,
    },
  };
}

export async function getScenarioDetails(id: string) {
  const scenario = await prisma.marketScenario.findUnique({
    where: { id },
    include: {
      candles: {
        orderBy: { sequenceIndex: "asc" },
      },
      _count: {
        select: {
          contentBlocks: true,
          lessonLinks: true,
          questions: true,
        },
      },
    },
  });

  if (!scenario) {
    throw new NotFoundError("Market scenario not found.");
  }

  return {
    id: scenario.id,
    name: scenario.name,
    description: scenario.description,
    scenarioType: scenario.scenarioType,
    difficulty: scenario.difficulty,
    generationType: scenario.generationType,
    timeframe: scenario.timeframe,
    createdAt: scenario.createdAt,
    updatedAt: scenario.updatedAt,
    referenceCount:
      scenario._count.contentBlocks +
      scenario._count.lessonLinks +
      scenario._count.questions,
    references: {
      contentBlocks: scenario._count.contentBlocks,
      lessonLinks: scenario._count.lessonLinks,
      questions: scenario._count.questions,
    },
    candles: scenario.candles.map(formatCandle),
  };
}

export async function createScenario(
  adminUserId: string,
  input: CreateScenarioInput,
) {
  const created = await prisma.marketScenario.create({
    data: {
      createdById: adminUserId,
      name: input.name,
      description: input.description,
      scenarioType: input.scenarioType,
      difficulty: input.difficulty,
      timeframe: input.timeframe,
      generationType: "ADMIN_CREATED",
    },
  });

  return getScenarioDetails(created.id);
}

export async function updateScenario(
  id: string,
  input: UpdateScenarioInput,
) {
  const existing = await prisma.marketScenario.findUnique({
    where: { id },
    select: { id: true },
  });

  if (!existing) {
    throw new NotFoundError("Market scenario not found.");
  }

  await prisma.marketScenario.update({
    where: { id },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.scenarioType !== undefined ? { scenarioType: input.scenarioType } : {}),
      ...(input.difficulty !== undefined ? { difficulty: input.difficulty } : {}),
      ...(input.timeframe !== undefined ? { timeframe: input.timeframe } : {}),
    },
  });

  return getScenarioDetails(id);
}

export async function deleteScenario(id: string) {
  const existing = await prisma.marketScenario.findUnique({
    where: { id },
    include: {
      _count: {
        select: {
          contentBlocks: true,
          lessonLinks: true,
          questions: true,
        },
      },
    },
  });

  if (!existing) {
    throw new NotFoundError("Market scenario not found.");
  }

  const totalRefs =
    existing._count.contentBlocks +
    existing._count.lessonLinks +
    existing._count.questions;

  if (totalRefs > 0) {
    throw new ConflictError(
      "Cannot delete scenario because it is currently referenced by lesson content or quiz questions.",
    );
  }

  await prisma.marketScenario.delete({
    where: { id },
  });
}

export async function addCandle(scenarioId: string, input: ScenarioCandleInput) {
  await prisma.$transaction(async (tx) => {
    const scenario = await tx.marketScenario.findUnique({
      where: { id: scenarioId },
      select: { id: true },
    });

    if (!scenario) {
      throw new NotFoundError("Market scenario not found.");
    }

    let sequenceIndex = input.sequenceIndex;
    if (sequenceIndex === undefined) {
      const maxAgg = await tx.scenarioCandle.aggregate({
        where: { scenarioId },
        _max: { sequenceIndex: true },
      });
      sequenceIndex =
        maxAgg._max.sequenceIndex !== null ? maxAgg._max.sequenceIndex + 1 : 0;
    } else {
      const duplicate = await tx.scenarioCandle.findUnique({
        where: {
          scenarioId_sequenceIndex: { scenarioId, sequenceIndex },
        },
        select: { id: true },
      });
      if (duplicate) {
        throw new ConflictError(
          `A candle with sequenceIndex ${sequenceIndex} already exists in this scenario.`,
        );
      }
    }

    await tx.scenarioCandle.create({
      data: {
        scenarioId,
        sequenceIndex,
        timestamp: input.timestamp,
        open: input.open,
        high: input.high,
        low: input.low,
        close: input.close,
        volume: BigInt(input.volume),
      },
    });
  });

  return getScenarioDetails(scenarioId);
}

export async function replaceCandles(
  scenarioId: string,
  candles: ScenarioCandleInput[],
) {
  await prisma.$transaction(async (tx) => {
    const scenario = await tx.marketScenario.findUnique({
      where: { id: scenarioId },
      select: { id: true },
    });

    if (!scenario) {
      throw new NotFoundError("Market scenario not found.");
    }

    await tx.scenarioCandle.deleteMany({
      where: { scenarioId },
    });

    if (candles.length > 0) {
      await tx.scenarioCandle.createMany({
        data: candles.map((c, idx) => ({
          scenarioId,
          sequenceIndex: c.sequenceIndex ?? idx,
          timestamp: c.timestamp,
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
          volume: BigInt(c.volume),
        })),
      });
    }
  });

  return getScenarioDetails(scenarioId);
}

export async function deleteCandle(scenarioId: string, candleId: string) {
  const existing = await prisma.scenarioCandle.findFirst({
    where: { id: candleId, scenarioId },
    select: { id: true },
  });

  if (!existing) {
    throw new NotFoundError("Candle not found in this scenario.");
  }

  await prisma.scenarioCandle.delete({
    where: { id: candleId },
  });

  return getScenarioDetails(scenarioId);
}
