import {
  booleanValue,
  customValidator,
  enumValue,
  fail,
  intValue,
  nullable,
  optional,
  stringValue,
  uuidArrayValue,
  uuidValue,
  type Validator,
} from "../utils/validation.js";

/* -------------------------------------------------------------------------- */
/* Constants & Types                                                          */
/* -------------------------------------------------------------------------- */

export const QUIZ_STATUSES = ["DRAFT", "PUBLISHED", "ARCHIVED"] as const;
export type QuizStatus = (typeof QUIZ_STATUSES)[number];

export interface OptionInput {
  optionText: string;
  isCorrect: boolean;
  orderIndex?: number | undefined;
}

export interface CreateQuizInput {
  lessonId: string;
  title: string;
  description?: string | null | undefined;
  timeLimitSeconds: number;
  passingScore: number;
  xpReward?: number | undefined;
}

export interface UpdateQuizInput {
  title?: string | undefined;
  description?: string | null | undefined;
  timeLimitSeconds?: number | undefined;
  passingScore?: number | undefined;
  xpReward?: number | undefined;
}

export interface CreateQuestionInput {
  questionText: string;
  points: number;
  orderIndex?: number | undefined;
  explanation?: string | null | undefined;
  scenarioId?: string | null | undefined;
  options: OptionInput[];
}

export interface UpdateQuestionInput {
  questionText?: string | undefined;
  points?: number | undefined;
  orderIndex?: number | undefined;
  explanation?: string | null | undefined;
  scenarioId?: string | null | undefined;
  options?: OptionInput[] | undefined;
}

export interface AnswerSubmissionItem {
  questionId: string;
  selectedOptionId: string;
}

/* -------------------------------------------------------------------------- */
/* Custom Validators                                                          */
/* -------------------------------------------------------------------------- */

const optionTextValidator = stringValue({ min: 1, max: 1000, trim: true });
const optionBoolValidator = booleanValue();
const optionOrderValidator = optional(intValue({ min: 0, max: 100 }));

/**
 * Validates that a question has exactly 4 options and exactly 1 correct option.
 */
export function questionOptionsValue(isOptional = false): Validator<OptionInput[]> {
  return customValidator((value, field) => {
    if (!Array.isArray(value)) {
      fail(field, "Options must be an array.");
    }
    if (value.length !== 4) {
      fail(field, "A question must have exactly 4 options.");
    }

    const parsed: OptionInput[] = [];
    let correctCount = 0;
    const seenOrders = new Set<number>();

    for (let i = 0; i < value.length; i++) {
      const item = value[i];
      if (typeof item !== "object" || item === null || Array.isArray(item)) {
        fail(`${field}[${i}]`, "Each option must be an object.");
      }

      const obj = item as Record<string, unknown>;
      const optionText = optionTextValidator.parse(
        obj.optionText,
        `${field}[${i}].optionText`,
      );
      const isCorrect = optionBoolValidator.parse(
        obj.isCorrect,
        `${field}[${i}].isCorrect`,
      );
      const orderIndex =
        obj.orderIndex !== undefined
          ? optionOrderValidator.parse(obj.orderIndex, `${field}[${i}].orderIndex`)
          : i;

      if (orderIndex !== undefined) {
        if (seenOrders.has(orderIndex)) {
          fail(`${field}[${i}].orderIndex`, "Option orderIndex values must be unique.");
        }
        seenOrders.add(orderIndex);
      }

      if (isCorrect) {
        correctCount += 1;
      }

      parsed.push({
        optionText,
        isCorrect,
        orderIndex: orderIndex ?? i,
      });
    }

    if (correctCount !== 1) {
      fail(field, "A question must have exactly 1 correct option.");
    }

    return parsed;
  }, isOptional);
}

const itemQuestionIdValidator = uuidValue();
const itemOptionIdValidator = uuidValue();

export function answerListValue(): Validator<AnswerSubmissionItem[]> {
  return customValidator((value, field) => {
    if (!Array.isArray(value)) {
      fail(field, "Answers must be an array.");
    }
    if (value.length === 0) {
      fail(field, "At least one answer must be provided.");
    }
    if (value.length > 200) {
      fail(field, "Too many answers in a single request.");
    }

    const parsed: AnswerSubmissionItem[] = [];
    const seenQuestionIds = new Set<string>();

    for (let i = 0; i < value.length; i++) {
      const item = value[i];
      if (typeof item !== "object" || item === null || Array.isArray(item)) {
        fail(`${field}[${i}]`, "Each answer must be an object.");
      }

      const obj = item as Record<string, unknown>;
      const questionId = itemQuestionIdValidator.parse(
        obj.questionId,
        `${field}[${i}].questionId`,
      );
      const selectedOptionId = itemOptionIdValidator.parse(
        obj.selectedOptionId,
        `${field}[${i}].selectedOptionId`,
      );

      if (seenQuestionIds.has(questionId)) {
        fail(`${field}[${i}].questionId`, "Duplicate questionId in answers payload.");
      }
      seenQuestionIds.add(questionId);

      parsed.push({ questionId, selectedOptionId });
    }

    return parsed;
  });
}

/* -------------------------------------------------------------------------- */
/* Route Param Shapes                                                         */
/* -------------------------------------------------------------------------- */

export const entityIdParamsShape = {
  id: uuidValue(),
};

export const quizIdParamsShape = {
  quizId: uuidValue(),
};

export const lessonIdParamsShape = {
  lessonId: uuidValue(),
};

export const attemptIdParamsShape = {
  attemptId: uuidValue(),
};

export const quizQuestionParamsShape = {
  quizId: uuidValue(),
  questionId: uuidValue(),
};

export const attemptQuestionParamsShape = {
  attemptId: uuidValue(),
  questionId: uuidValue(),
};

/* -------------------------------------------------------------------------- */
/* Admin Quiz Validation Shapes                                               */
/* -------------------------------------------------------------------------- */

export const quizListQueryShape = {
  page: optional(intValue({ min: 1 })),
  limit: optional(intValue({ min: 1, max: 100 })),
  search: optional(stringValue({ max: 200, trim: true })),
  status: optional(enumValue(QUIZ_STATUSES)),
  lessonId: optional(uuidValue()),
  moduleId: optional(uuidValue()),
  sortBy: optional(enumValue(["createdAt", "updatedAt", "title", "passingScore"])),
  order: optional(enumValue(["asc", "desc"])),
};

export const createQuizShape = {
  lessonId: uuidValue(),
  title: stringValue({ min: 1, max: 255, trim: true }),
  description: optional(nullable(stringValue({ max: 2000, trim: true }))),
  timeLimitSeconds: intValue({ min: 10, max: 14400 }),
  passingScore: intValue({ min: 0, max: 100 }),
  xpReward: optional(intValue({ min: 0, max: 10000 })),
};

export const updateQuizShape = {
  title: stringValue({ min: 1, max: 255, trim: true }),
  description: nullable(stringValue({ max: 2000, trim: true })),
  timeLimitSeconds: intValue({ min: 10, max: 14400 }),
  passingScore: intValue({ min: 0, max: 100 }),
  xpReward: intValue({ min: 0, max: 10000 }),
};

export const createQuestionShape = {
  questionText: stringValue({ min: 1, max: 4000, trim: true }),
  points: intValue({ min: 1, max: 1000 }),
  orderIndex: optional(intValue({ min: 0, max: 100000 })),
  explanation: optional(nullable(stringValue({ max: 4000, trim: true }))),
  scenarioId: optional(nullable(uuidValue())),
  options: questionOptionsValue(false),
};

export const updateQuestionShape = {
  questionText: stringValue({ min: 1, max: 4000, trim: true }),
  points: intValue({ min: 1, max: 1000 }),
  orderIndex: intValue({ min: 0, max: 100000 }),
  explanation: nullable(stringValue({ max: 4000, trim: true })),
  scenarioId: nullable(uuidValue()),
  options: questionOptionsValue(true),
};

export const reorderQuestionsShape = {
  questionIds: uuidArrayValue({ min: 1, max: 200 }),
};

/* -------------------------------------------------------------------------- */
/* Learner Attempt Validation Shapes                                          */
/* -------------------------------------------------------------------------- */

export const saveAnswersShape = {
  answers: answerListValue(),
};
