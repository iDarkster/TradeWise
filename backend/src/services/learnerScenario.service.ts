import { prisma } from "../lib/prisma.js";
import { NotFoundError } from "../utils/apiError.js";
import type {
  AnnotationType,
  ScenarioAnnotation,
  ScenarioBlockConfig,
} from "../validators/learning.validator.js";

/* -------------------------------------------------------------------------- */
/* DTO Interfaces for Learner Scenario Delivery                               */
/* -------------------------------------------------------------------------- */

export interface ScenarioCandleDto {
  sequenceIndex: number;
  timestamp: Date;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number | null;
}

export interface ScenarioMetadataDto {
  id: string;
  name: string;
  description: string;
  scenarioType: string;
  difficulty: string;
  timeframe: string;
  totalCandles: number;
}

export interface ScenarioInteractionDto {
  interactive: boolean;
  initialCandlesVisible: number;
  showVolume: boolean;
}

export interface ScenarioAnnotationDto {
  candleIndex: number;
  text: string;
  type: AnnotationType;
}

export interface LearnerScenarioDeliveryDto {
  metadata: ScenarioMetadataDto;
  interaction: ScenarioInteractionDto;
  instructions?: string;
  annotations: ScenarioAnnotationDto[];
  candles: ScenarioCandleDto[];
}

/* -------------------------------------------------------------------------- */
/* Domain Operations                                                          */
/* -------------------------------------------------------------------------- */

/**
 * Retrieves educational synthetic scenario data in the context of an authorized published lesson.
 * Enforces:
 * 1. Lesson is PUBLISHED.
 * 2. Parent Module is PUBLISHED.
 * 3. The scenario is linked to a SCENARIO content block in that specific lesson.
 * Delivers candles strictly ordered by sequenceIndex ASC.
 */
export async function getLessonScenarioData(
  lessonId: string,
  scenarioId: string,
): Promise<LearnerScenarioDeliveryDto> {
  // Validate lesson publication and parent module publication
  const lesson = await prisma.lesson.findFirst({
    where: {
      id: lessonId,
      status: "PUBLISHED",
      module: { status: "PUBLISHED" },
    },
    select: {
      id: true,
      contentBlocks: {
        where: {
          type: "SCENARIO",
          scenarioId,
        },
        select: {
          id: true,
          config: true,
        },
      },
    },
  });

  if (!lesson || lesson.contentBlocks.length === 0) {
    throw new NotFoundError(
      "Scenario not found or not associated with an accessible published lesson.",
    );
  }

  // Retrieve the scenario with candles ordered by sequenceIndex
  const scenario = await prisma.marketScenario.findUnique({
    where: { id: scenarioId },
    include: {
      candles: {
        orderBy: { sequenceIndex: "asc" },
      },
    },
  });

  if (!scenario) {
    throw new NotFoundError("Market scenario not found.");
  }

  // Parse block configuration from the first matching scenario block in this lesson
  const blockConfig = (lesson.contentBlocks[0]?.config as ScenarioBlockConfig | null) ?? null;

  const interactive = blockConfig?.interactive ?? true;
  const initialCandlesVisible =
    blockConfig?.initialCandlesVisible !== undefined && blockConfig.initialCandlesVisible > 0
      ? blockConfig.initialCandlesVisible
      : Math.min(10, scenario.candles.length);
  const showVolume = blockConfig?.showVolume ?? false;

  const rawAnnotations: ScenarioAnnotation[] = blockConfig?.annotations ?? [];
  const annotations: ScenarioAnnotationDto[] = rawAnnotations.map((a) => ({
    candleIndex: a.candleIndex,
    text: a.text,
    type: a.type ?? "NOTE",
  }));

  const candles: ScenarioCandleDto[] = scenario.candles.map((c) => ({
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
      interactive,
      initialCandlesVisible,
      showVolume,
    },
    instructions: scenario.description,
    annotations,
    candles,
  };
}
