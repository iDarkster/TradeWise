import {
  customValidator,
  dateValue,
  enumValue,
  fail,
  intValue,
  optional,
  stringValue,
  uuidValue,
  type Validator,
} from "../utils/validation.js";

/* -------------------------------------------------------------------------- */
/* Constants & Types                                                          */
/* -------------------------------------------------------------------------- */

export const SCENARIO_DIFFICULTIES = [
  "BEGINNER",
  "INTERMEDIATE",
  "ADVANCED",
] as const;
export type ScenarioDifficulty = (typeof SCENARIO_DIFFICULTIES)[number];

export interface CreateScenarioInput {
  name: string;
  description: string;
  scenarioType: string;
  difficulty: ScenarioDifficulty;
  timeframe: string;
}

export interface UpdateScenarioInput {
  name?: string | undefined;
  description?: string | undefined;
  scenarioType?: string | undefined;
  difficulty?: ScenarioDifficulty | undefined;
  timeframe?: string | undefined;
}

export interface ScenarioCandleInput {
  sequenceIndex?: number | undefined;
  timestamp: Date;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

function expectPositivePrice(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    fail(field, "Must be a positive number greater than 0.");
  }
  return value;
}

const candleTimestampValidator = dateValue();
const candleVolumeValidator = intValue({ min: 0 });
const candleSeqValidator = optional(intValue({ min: 0, max: 100000 }));

function parseSingleCandle(
  raw: unknown,
  fieldPrefix: string,
): ScenarioCandleInput {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    fail(fieldPrefix, "Candle must be an object.");
  }

  const obj = raw as Record<string, unknown>;
  const timestamp = candleTimestampValidator.parse(
    obj.timestamp,
    `${fieldPrefix}.timestamp`,
  );
  const open = expectPositivePrice(obj.open, `${fieldPrefix}.open`);
  const high = expectPositivePrice(obj.high, `${fieldPrefix}.high`);
  const low = expectPositivePrice(obj.low, `${fieldPrefix}.low`);
  const close = expectPositivePrice(obj.close, `${fieldPrefix}.close`);
  const volume = candleVolumeValidator.parse(obj.volume, `${fieldPrefix}.volume`);
  const sequenceIndex =
    obj.sequenceIndex !== undefined
      ? candleSeqValidator.parse(obj.sequenceIndex, `${fieldPrefix}.sequenceIndex`)
      : undefined;

  if (high < Math.max(open, close)) {
    fail(
      `${fieldPrefix}.high`,
      "High price must be greater than or equal to max(open, close).",
    );
  }
  if (low > Math.min(open, close)) {
    fail(
      `${fieldPrefix}.low`,
      "Low price must be less than or equal to min(open, close).",
    );
  }
  if (high < low) {
    fail(`${fieldPrefix}.high`, "High price must be greater than or equal to low.");
  }

  return {
    sequenceIndex,
    timestamp,
    open,
    high,
    low,
    close,
    volume,
  };
}

export function candleArrayValue(): Validator<ScenarioCandleInput[]> {
  return customValidator((value, field) => {
    if (!Array.isArray(value)) {
      fail(field, "Candles must be an array.");
    }
    if (value.length > 500) {
      fail(field, "Cannot exceed 500 candles in a single scenario.");
    }

    const parsed: ScenarioCandleInput[] = [];
    const seenSeq = new Set<number>();

    for (let i = 0; i < value.length; i++) {
      const candle = parseSingleCandle(value[i], `${field}[${i}]`);
      const seq = candle.sequenceIndex ?? i;
      if (seenSeq.has(seq)) {
        fail(
          `${field}[${i}].sequenceIndex`,
          `Duplicate sequenceIndex (${seq}).`,
        );
      }
      seenSeq.add(seq);
      parsed.push({ ...candle, sequenceIndex: seq });
    }

    return parsed;
  });
}

/* -------------------------------------------------------------------------- */
/* Route Param & Body Shapes                                                  */
/* -------------------------------------------------------------------------- */

export const scenarioIdParamsShape = {
  id: uuidValue(),
};

export const scenarioCandleParamsShape = {
  id: uuidValue(),
  candleId: uuidValue(),
};

export const scenarioListQueryShape = {
  page: optional(intValue({ min: 1 })),
  limit: optional(intValue({ min: 1, max: 100 })),
  search: optional(stringValue({ max: 200, trim: true })),
  difficulty: optional(enumValue(SCENARIO_DIFFICULTIES)),
  timeframe: optional(stringValue({ min: 1, max: 16, trim: true })),
};

export const createScenarioShape = {
  name: stringValue({ min: 1, max: 200, trim: true }),
  description: stringValue({ min: 1, max: 2000, trim: true }),
  scenarioType: stringValue({ min: 1, max: 100, trim: true }),
  difficulty: enumValue(SCENARIO_DIFFICULTIES),
  timeframe: stringValue({ min: 1, max: 16, trim: true }),
};

export const updateScenarioShape = {
  name: stringValue({ min: 1, max: 200, trim: true }),
  description: stringValue({ min: 1, max: 2000, trim: true }),
  scenarioType: stringValue({ min: 1, max: 100, trim: true }),
  difficulty: enumValue(SCENARIO_DIFFICULTIES),
  timeframe: stringValue({ min: 1, max: 16, trim: true }),
};

export const createCandleShape = {
  candle: customValidator((value, field) => parseSingleCandle(value, field)),
};

export const batchReplaceCandlesShape = {
  candles: candleArrayValue(),
};
