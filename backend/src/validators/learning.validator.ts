import {
  arrayValue,
  booleanValue,
  customValidator,
  enumValue,
  fail,
  intValue,
  nullable,
  optional,
  slugValue,
  stringValue,
  uuidArrayValue,
  uuidValue,
  type Validator,
} from "../utils/validation.js";

/* -------------------------------------------------------------------------- */
/* Constants & Domain Enums                                                   */
/* -------------------------------------------------------------------------- */

export const CONTENT_STATUSES = ["DRAFT", "PUBLISHED", "ARCHIVED"] as const;
export type ContentStatus = (typeof CONTENT_STATUSES)[number];

export const CONTENT_BLOCK_TYPES = [
  "MARKDOWN",
  "IMAGE",
  "VIDEO",
  "CALLOUT",
  "CODE",
  "SCENARIO",
] as const;
export type ContentBlockType = (typeof CONTENT_BLOCK_TYPES)[number];

export const VIDEO_PROVIDERS = ["YOUTUBE", "VIMEO", "EXTERNAL"] as const;
export type VideoProvider = (typeof VIDEO_PROVIDERS)[number];

export const CALLOUT_VARIANTS = ["INFO", "WARNING", "TIP", "NOTE"] as const;
export type CalloutVariant = (typeof CALLOUT_VARIANTS)[number];

export const IMAGE_ASPECT_RATIOS = ["16:9", "4:3", "1:1", "auto"] as const;
export type ImageAspectRatio = (typeof IMAGE_ASPECT_RATIOS)[number];

export const ANNOTATION_TYPES = [
  "BUY_SIGNAL",
  "SELL_SIGNAL",
  "SUPPORT",
  "RESISTANCE",
  "NOTE",
] as const;
export type AnnotationType = (typeof ANNOTATION_TYPES)[number];

/* -------------------------------------------------------------------------- */
/* Block Configuration Types                                                  */
/* -------------------------------------------------------------------------- */

export interface MarkdownBlockConfig {
  leadParagraph?: boolean;
}

export interface ImageBlockConfig {
  url: string;
  altText: string;
  caption?: string;
  aspectRatio?: ImageAspectRatio;
}

export interface VideoBlockConfig {
  provider: VideoProvider;
  embedUrl: string;
  title?: string;
  durationSeconds?: number;
}

export interface CalloutBlockConfig {
  variant: CalloutVariant;
  title?: string;
}

export interface CodeBlockConfig {
  language: string;
  showLineNumbers?: boolean;
  highlightLines?: number[];
}

export interface ScenarioAnnotation {
  candleIndex: number;
  text: string;
  type?: AnnotationType;
}

export interface ScenarioBlockConfig {
  interactive: boolean;
  initialCandlesVisible: number;
  showVolume?: boolean;
  annotations?: ScenarioAnnotation[];
}

export type ContentBlockConfig =
  | MarkdownBlockConfig
  | ImageBlockConfig
  | VideoBlockConfig
  | CalloutBlockConfig
  | CodeBlockConfig
  | ScenarioBlockConfig;

export interface ContentBlockInput {
  id?: string;
  type: ContentBlockType;
  orderIndex: number;
  markdownContent?: string | null;
  config?: ContentBlockConfig | null;
  scenarioId?: string | null;
}

/* -------------------------------------------------------------------------- */
/* Strict URL and Domain Patterns                                             */
/* -------------------------------------------------------------------------- */

const HTTPS_URL_PATTERN = /^https:\/\/[^\s$.?#].[^\s]*$/i;
const YOUTUBE_EMBED_PATTERN =
  /^https:\/\/(www\.)?youtube\.com\/embed\/[a-zA-Z0-9_-]+(\?.*)?$/;
const VIMEO_EMBED_PATTERN =
  /^https:\/\/player\.vimeo\.com\/video\/[0-9]+(\?.*)?$/;
const CODE_LANGUAGE_PATTERN = /^[a-z0-9_-]{1,32}$/;

function checkUnknownKeys(
  record: Record<string, unknown>,
  allowed: readonly string[],
  prefix: string,
): void {
  const allowedSet = new Set(allowed);
  for (const key of Object.keys(record)) {
    if (!allowedSet.has(key)) {
      fail(prefix ? `${prefix}.${key}` : key, `Unexpected key "${key}".`);
    }
  }
}

/* -------------------------------------------------------------------------- */
/* Type-Specific Configuration Parsers                                        */
/* -------------------------------------------------------------------------- */

export function validateMarkdownBlockConfig(
  config: unknown,
  field = "config",
): MarkdownBlockConfig {
  if (typeof config !== "object" || config === null || Array.isArray(config)) {
    fail(field, "Must be a JSON object.");
  }

  const rec = config as Record<string, unknown>;
  checkUnknownKeys(rec, ["leadParagraph"], field);

  const result: MarkdownBlockConfig = {};
  if (rec.leadParagraph !== undefined) {
    result.leadParagraph = booleanValue().parse(
      rec.leadParagraph,
      `${field}.leadParagraph`,
    );
  }

  return result;
}

export function validateImageBlockConfig(
  config: unknown,
  field = "config",
): ImageBlockConfig {
  if (typeof config !== "object" || config === null || Array.isArray(config)) {
    fail(field, "Must be a JSON object.");
  }

  const rec = config as Record<string, unknown>;
  checkUnknownKeys(rec, ["url", "altText", "caption", "aspectRatio"], field);

  if (rec.url === undefined || typeof rec.url !== "string") {
    fail(`${field}.url`, "Image URL is required.");
  }
  const url = rec.url.trim();
  if (!HTTPS_URL_PATTERN.test(url)) {
    fail(`${field}.url`, "Must be a valid absolute HTTPS URL.");
  }

  if (rec.altText === undefined || typeof rec.altText !== "string") {
    fail(`${field}.altText`, "Alt text is required for accessibility.");
  }
  const altText = rec.altText.trim();
  if (altText.length === 0 || altText.length > 500) {
    fail(`${field}.altText`, "Alt text must be between 1 and 500 characters.");
  }

  const result: ImageBlockConfig = { url, altText };

  if (rec.caption !== undefined) {
    if (typeof rec.caption !== "string") {
      fail(`${field}.caption`, "Caption must be a string.");
    }
    const caption = rec.caption.trim();
    if (caption.length > 500) {
      fail(`${field}.caption`, "Caption must be at most 500 characters long.");
    }
    result.caption = caption;
  }

  if (rec.aspectRatio !== undefined) {
    result.aspectRatio = enumValue(IMAGE_ASPECT_RATIOS).parse(
      rec.aspectRatio,
      `${field}.aspectRatio`,
    );
  }

  return result;
}

export function validateVideoBlockConfig(
  config: unknown,
  field = "config",
): VideoBlockConfig {
  if (typeof config !== "object" || config === null || Array.isArray(config)) {
    fail(field, "Must be a JSON object.");
  }

  const rec = config as Record<string, unknown>;
  checkUnknownKeys(
    rec,
    ["provider", "embedUrl", "title", "durationSeconds"],
    field,
  );

  const provider = enumValue(VIDEO_PROVIDERS).parse(
    rec.provider,
    `${field}.provider`,
  );

  if (rec.embedUrl === undefined || typeof rec.embedUrl !== "string") {
    fail(`${field}.embedUrl`, "Embed URL is required.");
  }
  const embedUrl = rec.embedUrl.trim();

  // Reject raw iframe HTML or unsafe schemes
  if (
    embedUrl.toLowerCase().includes("<iframe") ||
    embedUrl.toLowerCase().includes("<script") ||
    embedUrl.toLowerCase().startsWith("javascript:")
  ) {
    fail(
      `${field}.embedUrl`,
      "Raw HTML or iframe code is not permitted. Provide a safe embed URL.",
    );
  }

  if (provider === "YOUTUBE") {
    if (!YOUTUBE_EMBED_PATTERN.test(embedUrl)) {
      fail(
        `${field}.embedUrl`,
        "Must be a valid YouTube embed URL (e.g. https://www.youtube.com/embed/VIDEO_ID).",
      );
    }
  } else if (provider === "VIMEO") {
    if (!VIMEO_EMBED_PATTERN.test(embedUrl)) {
      fail(
        `${field}.embedUrl`,
        "Must be a valid Vimeo embed URL (e.g. https://player.vimeo.com/video/VIDEO_ID).",
      );
    }
  } else {
    // EXTERNAL
    if (!HTTPS_URL_PATTERN.test(embedUrl)) {
      fail(`${field}.embedUrl`, "Must be a valid absolute HTTPS embed URL.");
    }
  }

  const result: VideoBlockConfig = { provider, embedUrl };

  if (rec.title !== undefined) {
    if (typeof rec.title !== "string") {
      fail(`${field}.title`, "Title must be a string.");
    }
    const title = rec.title.trim();
    if (title.length > 255) {
      fail(`${field}.title`, "Title must be at most 255 characters long.");
    }
    result.title = title;
  }

  if (rec.durationSeconds !== undefined) {
    result.durationSeconds = intValue({ min: 1, max: 86400 }).parse(
      rec.durationSeconds,
      `${field}.durationSeconds`,
    );
  }

  return result;
}

export function validateCalloutBlockConfig(
  config: unknown,
  field = "config",
): CalloutBlockConfig {
  if (typeof config !== "object" || config === null || Array.isArray(config)) {
    fail(field, "Must be a JSON object.");
  }

  const rec = config as Record<string, unknown>;
  checkUnknownKeys(rec, ["variant", "title"], field);

  const variant = enumValue(CALLOUT_VARIANTS).parse(
    rec.variant,
    `${field}.variant`,
  );

  const result: CalloutBlockConfig = { variant };

  if (rec.title !== undefined) {
    if (typeof rec.title !== "string") {
      fail(`${field}.title`, "Title must be a string.");
    }
    const title = rec.title.trim();
    if (title.length > 128) {
      fail(`${field}.title`, "Title must be at most 128 characters long.");
    }
    result.title = title;
  }

  return result;
}

export function validateCodeBlockConfig(
  config: unknown,
  field = "config",
): CodeBlockConfig {
  if (typeof config !== "object" || config === null || Array.isArray(config)) {
    fail(field, "Must be a JSON object.");
  }

  const rec = config as Record<string, unknown>;
  checkUnknownKeys(
    rec,
    ["language", "showLineNumbers", "highlightLines"],
    field,
  );

  if (rec.language === undefined || typeof rec.language !== "string") {
    fail(`${field}.language`, "Language is required.");
  }
  const language = rec.language.trim().toLowerCase();
  if (!CODE_LANGUAGE_PATTERN.test(language)) {
    fail(
      `${field}.language`,
      "Language must be 1-32 lowercase alphanumeric characters, hyphens, or underscores.",
    );
  }

  const result: CodeBlockConfig = { language };

  if (rec.showLineNumbers !== undefined) {
    result.showLineNumbers = booleanValue().parse(
      rec.showLineNumbers,
      `${field}.showLineNumbers`,
    );
  }

  if (rec.highlightLines !== undefined) {
    if (!Array.isArray(rec.highlightLines)) {
      fail(`${field}.highlightLines`, "Must be an array of line numbers.");
    }
    const linesValidator = intValue({ min: 1 });
    result.highlightLines = rec.highlightLines.map((line, idx) =>
      linesValidator.parse(line, `${field}.highlightLines[${idx}]`),
    );
  }

  return result;
}

export function validateScenarioBlockConfig(
  config: unknown,
  field = "config",
): ScenarioBlockConfig {
  if (typeof config !== "object" || config === null || Array.isArray(config)) {
    fail(field, "Must be a JSON object.");
  }

  const rec = config as Record<string, unknown>;
  checkUnknownKeys(
    rec,
    ["interactive", "initialCandlesVisible", "showVolume", "annotations"],
    field,
  );

  const interactive = booleanValue().parse(
    rec.interactive,
    `${field}.interactive`,
  );
  const initialCandlesVisible = intValue({ min: 1 }).parse(
    rec.initialCandlesVisible,
    `${field}.initialCandlesVisible`,
  );

  const result: ScenarioBlockConfig = { interactive, initialCandlesVisible };

  if (rec.showVolume !== undefined) {
    result.showVolume = booleanValue().parse(
      rec.showVolume,
      `${field}.showVolume`,
    );
  }

  if (rec.annotations !== undefined) {
    if (!Array.isArray(rec.annotations)) {
      fail(`${field}.annotations`, "Must be an array of annotations.");
    }

    result.annotations = rec.annotations.map((ann, idx) => {
      const annField = `${field}.annotations[${idx}]`;
      if (typeof ann !== "object" || ann === null || Array.isArray(ann)) {
        fail(annField, "Must be an annotation object.");
      }

      const annRec = ann as Record<string, unknown>;
      checkUnknownKeys(annRec, ["candleIndex", "text", "type"], annField);

      const candleIndex = intValue({ min: 1 }).parse(
        annRec.candleIndex,
        `${annField}.candleIndex`,
      );

      if (typeof annRec.text !== "string") {
        fail(`${annField}.text`, "Annotation text is required.");
      }
      const text = annRec.text.trim();
      if (text.length === 0 || text.length > 255) {
        fail(
          `${annField}.text`,
          "Annotation text must be between 1 and 255 characters long.",
        );
      }

      const parsedAnn: ScenarioAnnotation = { candleIndex, text };

      if (annRec.type !== undefined) {
        parsedAnn.type = enumValue(ANNOTATION_TYPES).parse(
          annRec.type,
          `${annField}.type`,
        );
      }

      return parsedAnn;
    });
  }

  return result;
}

/* -------------------------------------------------------------------------- */
/* Content Block Validator (Polymorphic Cross-Field Enforcement)              */
/* -------------------------------------------------------------------------- */

export function contentBlockValidator(): Validator<ContentBlockInput> {
  const blockTypeValidator = enumValue(CONTENT_BLOCK_TYPES);
  const orderIndexValidator = intValue({ min: 0 });
  const uuidVal = uuidValue();

  return customValidator<ContentBlockInput>((value, field) => {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      fail(field, "Must be a content block object.");
    }

    const rec = value as Record<string, unknown>;
    checkUnknownKeys(
      rec,
      ["id", "type", "orderIndex", "markdownContent", "config", "scenarioId"],
      field,
    );

    const type = blockTypeValidator.parse(rec.type, `${field}.type`);
    const orderIndex = orderIndexValidator.parse(
      rec.orderIndex,
      `${field}.orderIndex`,
    );

    let id: string | undefined;
    if (rec.id !== undefined && rec.id !== null) {
      id = uuidVal.parse(rec.id, `${field}.id`);
    }

    let markdownContent: string | null = null;
    let config: ContentBlockConfig | null = null;
    let scenarioId: string | null = null;

    switch (type) {
      case "MARKDOWN": {
        if (typeof rec.markdownContent !== "string") {
          fail(
            `${field}.markdownContent`,
            "Markdown content is required for MARKDOWN blocks.",
          );
        }
        const trimmed = rec.markdownContent.trim();
        if (trimmed.length === 0) {
          fail(
            `${field}.markdownContent`,
            "Markdown content must not be empty.",
          );
        }
        if (trimmed.length > 100000) {
          fail(
            `${field}.markdownContent`,
            "Markdown content must be at most 100,000 characters long.",
          );
        }
        markdownContent = rec.markdownContent;

        if (rec.scenarioId !== undefined && rec.scenarioId !== null) {
          fail(
            `${field}.scenarioId`,
            "scenarioId must only be provided for SCENARIO blocks.",
          );
        }

        if (rec.config !== undefined && rec.config !== null) {
          config = validateMarkdownBlockConfig(
            rec.config,
            `${field}.config`,
          );
        }
        break;
      }

      case "IMAGE": {
        if (
          rec.markdownContent !== undefined &&
          rec.markdownContent !== null &&
          typeof rec.markdownContent === "string" &&
          rec.markdownContent.trim().length > 0
        ) {
          fail(
            `${field}.markdownContent`,
            "markdownContent must be null or omitted for IMAGE blocks.",
          );
        }

        if (rec.scenarioId !== undefined && rec.scenarioId !== null) {
          fail(
            `${field}.scenarioId`,
            "scenarioId must only be provided for SCENARIO blocks.",
          );
        }

        if (rec.config === undefined || rec.config === null) {
          fail(`${field}.config`, "Configuration is required for IMAGE blocks.");
        }
        config = validateImageBlockConfig(rec.config, `${field}.config`);
        break;
      }

      case "VIDEO": {
        if (
          rec.markdownContent !== undefined &&
          rec.markdownContent !== null &&
          typeof rec.markdownContent === "string" &&
          rec.markdownContent.trim().length > 0
        ) {
          fail(
            `${field}.markdownContent`,
            "markdownContent must be null or omitted for VIDEO blocks.",
          );
        }

        if (rec.scenarioId !== undefined && rec.scenarioId !== null) {
          fail(
            `${field}.scenarioId`,
            "scenarioId must only be provided for SCENARIO blocks.",
          );
        }

        if (rec.config === undefined || rec.config === null) {
          fail(`${field}.config`, "Configuration is required for VIDEO blocks.");
        }
        config = validateVideoBlockConfig(rec.config, `${field}.config`);
        break;
      }

      case "CALLOUT": {
        if (typeof rec.markdownContent !== "string") {
          fail(
            `${field}.markdownContent`,
            "Content is required for CALLOUT blocks.",
          );
        }
        const trimmed = rec.markdownContent.trim();
        if (trimmed.length === 0) {
          fail(
            `${field}.markdownContent`,
            "Callout content must not be empty.",
          );
        }
        if (trimmed.length > 10000) {
          fail(
            `${field}.markdownContent`,
            "Callout content must be at most 10,000 characters long.",
          );
        }
        markdownContent = rec.markdownContent;

        if (rec.scenarioId !== undefined && rec.scenarioId !== null) {
          fail(
            `${field}.scenarioId`,
            "scenarioId must only be provided for SCENARIO blocks.",
          );
        }

        if (rec.config === undefined || rec.config === null) {
          fail(
            `${field}.config`,
            "Configuration is required for CALLOUT blocks.",
          );
        }
        config = validateCalloutBlockConfig(rec.config, `${field}.config`);
        break;
      }

      case "CODE": {
        if (typeof rec.markdownContent !== "string") {
          fail(
            `${field}.markdownContent`,
            "Source code content is required for CODE blocks.",
          );
        }
        if (rec.markdownContent.length === 0) {
          fail(
            `${field}.markdownContent`,
            "Code source content must not be empty.",
          );
        }
        if (rec.markdownContent.length > 20000) {
          fail(
            `${field}.markdownContent`,
            "Code content must be at most 20,000 characters long.",
          );
        }
        markdownContent = rec.markdownContent;

        if (rec.scenarioId !== undefined && rec.scenarioId !== null) {
          fail(
            `${field}.scenarioId`,
            "scenarioId must only be provided for SCENARIO blocks.",
          );
        }

        if (rec.config === undefined || rec.config === null) {
          fail(`${field}.config`, "Configuration is required for CODE blocks.");
        }
        config = validateCodeBlockConfig(rec.config, `${field}.config`);
        break;
      }

      case "SCENARIO": {
        if (rec.scenarioId === undefined || rec.scenarioId === null) {
          fail(
            `${field}.scenarioId`,
            "scenarioId is required for SCENARIO blocks.",
          );
        }
        scenarioId = uuidVal.parse(rec.scenarioId, `${field}.scenarioId`);

        if (rec.markdownContent !== undefined && rec.markdownContent !== null) {
          if (typeof rec.markdownContent !== "string") {
            fail(
              `${field}.markdownContent`,
              "Instructions/commentary must be a string.",
            );
          }
          if (rec.markdownContent.length > 5000) {
            fail(
              `${field}.markdownContent`,
              "Instructions must be at most 5,000 characters long.",
            );
          }
          markdownContent = rec.markdownContent;
        }

        if (rec.config === undefined || rec.config === null) {
          fail(
            `${field}.config`,
            "Configuration is required for SCENARIO blocks.",
          );
        }
        config = validateScenarioBlockConfig(rec.config, `${field}.config`);
        break;
      }
    }

    const output: ContentBlockInput = {
      type,
      orderIndex,
      markdownContent,
      config,
      scenarioId,
    };

    if (id) {
      output.id = id;
    }

    return output;
  });
}

/* -------------------------------------------------------------------------- */
/* Learning Request Shapes (Modules, Lessons, Blocks)                         */
/* -------------------------------------------------------------------------- */

/**
 * Shape for creating a new Module.
 */
export const createModuleShape = {
  title: stringValue({ min: 1, max: 255, trim: true }),
  slug: optional(slugValue({ min: 3, max: 128 })),
  description: optional(stringValue({ max: 5000, trim: true })),
  orderIndex: optional(intValue({ min: 0 })),
};

/**
 * Shape for updating Module metadata.
 */
export const updateModuleShape = {
  title: stringValue({ min: 1, max: 255, trim: true }),
  slug: slugValue({ min: 3, max: 128 }),
  description: nullable(stringValue({ max: 5000, trim: true })),
  orderIndex: intValue({ min: 0 }),
};

/**
 * Shape for publishing a Module.
 * When publishing a module for the first time, initialLessonIds is required.
 */
export const publishModuleShape = {
  initialLessonIds: optional(uuidArrayValue({ min: 1, unique: true })),
};

/**
 * Shape for listing Modules with filtering, search, and pagination.
 */
export const moduleListQueryShape = {
  page: optional(intValue({ min: 1 })),
  limit: optional(intValue({ min: 1, max: 100 })),
  status: optional(enumValue(CONTENT_STATUSES)),
  search: optional(stringValue({ max: 200, trim: true })),
  sortBy: optional(
    enumValue(["orderIndex", "title", "createdAt", "publishedAt"] as const),
  ),
  order: optional(enumValue(["asc", "desc"] as const)),
};

/**
 * Shape for listing Lessons within a Module with filtering, search, and pagination.
 */
export const lessonListQueryShape = {
  page: optional(intValue({ min: 1 })),
  limit: optional(intValue({ min: 1, max: 100 })),
  status: optional(enumValue(CONTENT_STATUSES)),
  search: optional(stringValue({ max: 200, trim: true })),
  sortBy: optional(
    enumValue(["orderIndex", "title", "createdAt", "publishedAt"] as const),
  ),
  order: optional(enumValue(["asc", "desc"] as const)),
};

/**
 * Shape for creating a new Lesson within a Module.
 */
export const createLessonShape = {
  title: stringValue({ min: 1, max: 255, trim: true }),
  slug: optional(slugValue({ min: 3, max: 128 })),
  summary: optional(stringValue({ max: 2000, trim: true })),
  durationMinutes: optional(intValue({ min: 1, max: 480 })),
  orderIndex: optional(intValue({ min: 0 })),
};

/**
 * Shape for updating Lesson metadata.
 */
export const updateLessonShape = {
  title: stringValue({ min: 1, max: 255, trim: true }),
  slug: slugValue({ min: 3, max: 128 }),
  summary: nullable(stringValue({ max: 2000, trim: true })),
  durationMinutes: nullable(intValue({ min: 1, max: 480 })),
  orderIndex: intValue({ min: 0 }),
};

/**
 * Shape for atomically replacing all content blocks of a lesson.
 */
export const batchReplaceBlocksShape = {
  blocks: arrayValue(contentBlockValidator(), { min: 0 }),
};

/**
 * Shape for single block creation or modification.
 */
export const contentBlockShape = {
  block: contentBlockValidator(),
};

/**
 * Parameters shape for linking/unlinking a scenario to a lesson.
 */
export const linkScenarioParamsShape = {
  id: uuidValue(),
  scenarioId: uuidValue(),
};

/**
 * Parameters shape for lesson-scoped routes.
 */
export const moduleIdParamsShape = {
  moduleId: uuidValue(),
};

/**
 * Shape for learner module catalogue query.
 */
export const learnerCatalogueQueryShape = {
  page: optional(intValue({ min: 1 })),
  limit: optional(intValue({ min: 1, max: 100 })),
  search: optional(stringValue({ max: 200, trim: true })),
  sortBy: optional(
    enumValue(["orderIndex", "title", "createdAt", "publishedAt"] as const),
  ),
  order: optional(enumValue(["asc", "desc"] as const)),
};

/**
 * Shape for lesson progress overview query.
 */
export const progressOverviewQueryShape = {
  page: optional(intValue({ min: 1 })),
  limit: optional(intValue({ min: 1, max: 100 })),
  moduleId: optional(uuidValue()),
};

/**
 * Parameters shape for lesson scenario data delivery.
 */
export const lessonScenarioParamsShape = {
  lessonId: uuidValue(),
  scenarioId: uuidValue(),
};

/**
 * Parameters shape for single entity ID routes.
 */
export const entityIdParamsShape = {
  id: uuidValue(),
};
