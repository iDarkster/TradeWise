import { describe, expect, it } from "vitest";
import {
  jsonConfigValue,
  normalizeSlug,
  parseShape,
  slugValue,
  uuidArrayValue,
  ValidationFailure,
} from "../src/utils/validation.js";
import {
  batchReplaceBlocksShape,
  contentBlockValidator,
  createLessonShape,
  createModuleShape,
  publishModuleShape,
  updateLessonShape,
  updateModuleShape,
  validateCalloutBlockConfig,
  validateCodeBlockConfig,
  validateImageBlockConfig,
  validateMarkdownBlockConfig,
  validateScenarioBlockConfig,
  validateVideoBlockConfig,
  type ImageBlockConfig,
  type MarkdownBlockConfig,
  type ScenarioBlockConfig,
} from "../src/validators/learning.validator.js";

const VALID_UUID_1 = "11111111-1111-4111-8111-111111111111";
const VALID_UUID_2 = "22222222-2222-4222-8222-222222222222";

describe("Validation Utilities (Extended)", () => {
  describe("slugValue", () => {
    it("accepts valid kebab-case lowercase slugs", () => {
      const validator = slugValue();
      expect(validator.parse("technical-analysis", "slug")).toBe(
        "technical-analysis",
      );
      expect(validator.parse("intro-101", "slug")).toBe("intro-101");
      expect(validator.parse("a-b-c", "slug")).toBe("a-b-c");
      expect(validator.parse("abc", "slug")).toBe("abc");
      expect(validator.parse("a".repeat(128), "slug")).toBe("a".repeat(128));
    });

    it("rejects invalid slugs", () => {
      const validator = slugValue();
      expect(() => validator.parse("ab", "slug")).toThrow(
        /at least 3 characters/,
      );
      expect(() => validator.parse("a".repeat(129), "slug")).toThrow(
        /at most 128 characters/,
      );
      expect(() => validator.parse("-leading-hyphen", "slug")).toThrow(
        /lowercase kebab-case/,
      );
      expect(() => validator.parse("trailing-hyphen-", "slug")).toThrow(
        /lowercase kebab-case/,
      );
      expect(() => validator.parse("double--hyphen", "slug")).toThrow(
        /lowercase kebab-case/,
      );
      expect(() => validator.parse("Uppercase-Slug", "slug")).toThrow(
        /lowercase kebab-case/,
      );
      expect(() => validator.parse("with spaces", "slug")).toThrow(
        /lowercase kebab-case/,
      );
      expect(() => validator.parse("with_underscores", "slug")).toThrow(
        /lowercase kebab-case/,
      );
      expect(() => validator.parse(12345, "slug")).toThrow(/Must be a string/);
    });

    it("respects custom min/max options", () => {
      const validator = slugValue({ min: 5, max: 10 });
      expect(validator.parse("exact", "slug")).toBe("exact");
      expect(() => validator.parse("four", "slug")).toThrow(/at least 5/);
      expect(() => validator.parse("elevenchars", "slug")).toThrow(/at most 10/);
    });
  });

  describe("normalizeSlug", () => {
    it("normalizes arbitrary text to valid kebab-case", () => {
      expect(normalizeSlug("Technical Analysis 101")).toBe(
        "technical-analysis-101",
      );
      expect(normalizeSlug("  Análisis Técnico & Práctica!  ")).toBe(
        "analisis-tecnico-practica",
      );
      expect(normalizeSlug("---multiple---hyphens---")).toBe("multiple-hyphens");
      expect(normalizeSlug("Special @#$ Characters")).toBe(
        "special-characters",
      );
    });
  });

  describe("uuidArrayValue", () => {
    it("accepts valid arrays of UUIDs", () => {
      const validator = uuidArrayValue();
      const result = validator.parse([VALID_UUID_1, VALID_UUID_2], "ids");
      expect(result).toEqual([VALID_UUID_1, VALID_UUID_2]);
    });

    it("rejects non-array input", () => {
      const validator = uuidArrayValue();
      expect(() => validator.parse(VALID_UUID_1, "ids")).toThrow(
        /Must be an array of identifiers/,
      );
    });

    it("rejects invalid UUIDs within the array", () => {
      const validator = uuidArrayValue();
      expect(() => validator.parse([VALID_UUID_1, "not-a-uuid"], "ids")).toThrow(
        /Must be a valid identifier/,
      );
    });

    it("enforces uniqueness when option is enabled", () => {
      const validator = uuidArrayValue({ unique: true });
      expect(() =>
        validator.parse([VALID_UUID_1, VALID_UUID_1], "ids"),
      ).toThrow(/Duplicate identifier is not allowed/);
    });

    it("enforces min and max lengths", () => {
      const validator = uuidArrayValue({ min: 1, max: 2 });
      expect(() => validator.parse([], "ids")).toThrow(/at least 1 items/);
      expect(() =>
        validator.parse(
          [VALID_UUID_1, VALID_UUID_2, "33333333-3333-4333-8333-333333333333"],
          "ids",
        ),
      ).toThrow(/at most 2 items/);
    });
  });

  describe("jsonConfigValue", () => {
    it("accepts plain JSON objects", () => {
      const validator = jsonConfigValue();
      const obj = { key: "value", nested: { num: 42 } };
      expect(validator.parse(obj, "config")).toEqual(obj);
    });

    it("rejects primitives, arrays, and null", () => {
      const validator = jsonConfigValue();
      expect(() => validator.parse("string", "config")).toThrow(
        /Must be a JSON object/,
      );
      expect(() => validator.parse(123, "config")).toThrow(
        /Must be a JSON object/,
      );
      expect(() => validator.parse(null, "config")).toThrow(
        /Must be a JSON object/,
      );
      expect(() => validator.parse([1, 2, 3], "config")).toThrow(
        /Must be a JSON object/,
      );
    });

    it("runs a custom validator function when provided", () => {
      const validator = jsonConfigValue((rec, field) => {
        if (!rec.requiredKey) throw new Error(`${field}.requiredKey is missing`);
        return { validated: true };
      });

      expect(validator.parse({ requiredKey: true }, "config")).toEqual({
        validated: true,
      });
      expect(() => validator.parse({ other: true }, "config")).toThrow(
        /requiredKey is missing/,
      );
    });
  });
});

describe("Learning Validators — Module Shapes", () => {
  it("validates valid createModule input", () => {
    const input = {
      title: "Technical Analysis",
      slug: "technical-analysis",
      description: "Learn to read charts and market data.",
      orderIndex: 10,
    };
    const parsed = parseShape(createModuleShape, input);
    expect(parsed.title).toBe("Technical Analysis");
    expect(parsed.slug).toBe("technical-analysis");
    expect(parsed.description).toBe("Learn to read charts and market data.");
    expect(parsed.orderIndex).toBe(10);
  });

  it("validates createModule with optional fields omitted", () => {
    const input = { title: "Candlestick Basics" };
    const parsed = parseShape(createModuleShape, input);
    expect(parsed.title).toBe("Candlestick Basics");
    expect(parsed.slug).toBeUndefined();
    expect(parsed.description).toBeUndefined();
    expect(parsed.orderIndex).toBeUndefined();
  });

  it("rejects invalid createModule input", () => {
    expect(() =>
      parseShape(createModuleShape, {
        title: "",
        slug: "invalid slug with spaces",
        orderIndex: -5,
      }),
    ).toThrow(ValidationFailure);
  });

  it("validates updateModule input", () => {
    const input = {
      title: "Updated Title",
      slug: "updated-title",
      description: null,
      orderIndex: 20,
    };
    const parsed = parseShape(updateModuleShape, input);
    expect(parsed.description).toBeNull();
    expect(parsed.orderIndex).toBe(20);
  });

  it("validates publishModule with initialLessonIds", () => {
    const input = {
      initialLessonIds: [VALID_UUID_1, VALID_UUID_2],
    };
    const parsed = parseShape(publishModuleShape, input);
    expect(parsed.initialLessonIds).toEqual([VALID_UUID_1, VALID_UUID_2]);
  });

  it("rejects publishModule with duplicate initialLessonIds", () => {
    expect(() =>
      parseShape(publishModuleShape, {
        initialLessonIds: [VALID_UUID_1, VALID_UUID_1],
      }),
    ).toThrow(ValidationFailure);
  });
});

describe("Learning Validators — Lesson Shapes", () => {
  it("validates valid createLesson input", () => {
    const input = {
      title: "Support and Resistance",
      slug: "support-and-resistance",
      summary: "Understand key price levels.",
      durationMinutes: 15,
      orderIndex: 10,
    };
    const parsed = parseShape(createLessonShape, input);
    expect(parsed.title).toBe("Support and Resistance");
    expect(parsed.durationMinutes).toBe(15);
  });

  it("enforces durationMinutes bounds (1 to 480)", () => {
    expect(() =>
      parseShape(createLessonShape, {
        title: "Test",
        durationMinutes: 0,
      }),
    ).toThrow(ValidationFailure);

    expect(() =>
      parseShape(createLessonShape, {
        title: "Test",
        durationMinutes: 481,
      }),
    ).toThrow(ValidationFailure);

    const parsed = parseShape(createLessonShape, {
      title: "Test",
      durationMinutes: 480,
    });
    expect(parsed.durationMinutes).toBe(480);
  });

  it("validates updateLesson input with nullables", () => {
    const input = {
      title: "Updated Lesson",
      slug: "updated-lesson",
      summary: null,
      durationMinutes: null,
      orderIndex: 30,
    };
    const parsed = parseShape(updateLessonShape, input);
    expect(parsed.summary).toBeNull();
    expect(parsed.durationMinutes).toBeNull();
  });
});

describe("Learning Validators — Content Block Configs", () => {
  describe("MARKDOWN block", () => {
    it("validates markdown config with leadParagraph", () => {
      const config = validateMarkdownBlockConfig({ leadParagraph: true });
      expect(config.leadParagraph).toBe(true);
    });

    it("rejects unknown keys in markdown config", () => {
      expect(() =>
        validateMarkdownBlockConfig({ leadParagraph: true, rogue: "bad" }),
      ).toThrow(/Unexpected key "rogue"/);
    });
  });

  describe("IMAGE block", () => {
    it("validates a valid image config", () => {
      const config = validateImageBlockConfig({
        url: "https://example.com/charts/head-and-shoulders.png",
        altText: "Head and shoulders pattern diagram",
        caption: "Figure 1: Reversal pattern",
        aspectRatio: "16:9",
      });
      expect(config.url).toBe(
        "https://example.com/charts/head-and-shoulders.png",
      );
      expect(config.altText).toBe("Head and shoulders pattern diagram");
      expect(config.aspectRatio).toBe("16:9");
    });

    it("rejects non-HTTPS URLs and data URIs", () => {
      expect(() =>
        validateImageBlockConfig({
          url: "http://example.com/chart.png",
          altText: "Valid Alt Text",
        }),
      ).toThrow(/Must be a valid absolute HTTPS URL/);

      expect(() =>
        validateImageBlockConfig({
          url: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==",
          altText: "Valid Alt Text",
        }),
      ).toThrow(/Must be a valid absolute HTTPS URL/);
    });

    it("rejects empty alt text", () => {
      expect(() =>
        validateImageBlockConfig({
          url: "https://example.com/chart.png",
          altText: "   ",
        }),
      ).toThrow(/Alt text must be between 1 and 500 characters/);
    });

    it("rejects unknown keys in image config", () => {
      expect(() =>
        validateImageBlockConfig({
          url: "https://example.com/chart.png",
          altText: "Alt Text",
          invalidField: "boom",
        }),
      ).toThrow(/Unexpected key "invalidField"/);
    });
  });

  describe("VIDEO block", () => {
    it("validates YouTube embed URL", () => {
      const config = validateVideoBlockConfig({
        provider: "YOUTUBE",
        embedUrl: "https://www.youtube.com/embed/dQw4w9WgXcQ?rel=0",
        title: "Introduction Video",
        durationSeconds: 300,
      });
      expect(config.provider).toBe("YOUTUBE");
      expect(config.durationSeconds).toBe(300);
    });

    it("validates Vimeo embed URL", () => {
      const config = validateVideoBlockConfig({
        provider: "VIMEO",
        embedUrl: "https://player.vimeo.com/video/123456789",
      });
      expect(config.provider).toBe("VIMEO");
    });

    it("validates External HTTPS embed URL", () => {
      const config = validateVideoBlockConfig({
        provider: "EXTERNAL",
        embedUrl: "https://cdn.example.com/embed/lesson1.mp4",
      });
      expect(config.provider).toBe("EXTERNAL");
    });

    it("rejects raw iframe HTML or script tags", () => {
      expect(() =>
        validateVideoBlockConfig({
          provider: "YOUTUBE",
          embedUrl: '<iframe src="https://youtube.com/embed/abc"></iframe>',
        }),
      ).toThrow(/Raw HTML or iframe code is not permitted/);

      expect(() =>
        validateVideoBlockConfig({
          provider: "EXTERNAL",
          embedUrl: "javascript:alert(1)",
        }),
      ).toThrow(/Raw HTML or iframe code is not permitted/);
    });

    it("rejects non-embed YouTube URLs", () => {
      expect(() =>
        validateVideoBlockConfig({
          provider: "YOUTUBE",
          embedUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        }),
      ).toThrow(/Must be a valid YouTube embed URL/);
    });

    it("enforces durationSeconds bounds (1 to 86400)", () => {
      expect(() =>
        validateVideoBlockConfig({
          provider: "EXTERNAL",
          embedUrl: "https://cdn.example.com/v.mp4",
          durationSeconds: 0,
        }),
      ).toThrow(/greater than or equal to 1/);

      expect(() =>
        validateVideoBlockConfig({
          provider: "EXTERNAL",
          embedUrl: "https://cdn.example.com/v.mp4",
          durationSeconds: 86401,
        }),
      ).toThrow(/less than or equal to 86400/);
    });
  });

  describe("CALLOUT block", () => {
    it("validates valid callout variants", () => {
      for (const variant of ["INFO", "WARNING", "TIP", "NOTE"] as const) {
        const config = validateCalloutBlockConfig({
          variant,
          title: "Important Notice",
        });
        expect(config.variant).toBe(variant);
        expect(config.title).toBe("Important Notice");
      }
    });

    it("rejects invalid callout variant", () => {
      expect(() =>
        validateCalloutBlockConfig({ variant: "DANGER" }),
      ).toThrow(/Must be one of: INFO, WARNING, TIP, NOTE/);
    });
  });

  describe("CODE block", () => {
    it("validates valid code config with highlightLines", () => {
      const config = validateCodeBlockConfig({
        language: "python",
        showLineNumbers: true,
        highlightLines: [1, 2, 5],
      });
      expect(config.language).toBe("python");
      expect(config.showLineNumbers).toBe(true);
      expect(config.highlightLines).toEqual([1, 2, 5]);
    });

    it("normalizes language to lowercase and rejects invalid characters", () => {
      const config = validateCodeBlockConfig({ language: "TypeScript" });
      expect(config.language).toBe("typescript");

      expect(() =>
        validateCodeBlockConfig({ language: "py thon" }),
      ).toThrow(/Language must be 1-32 lowercase alphanumeric/);
    });

    it("rejects non-positive highlight lines", () => {
      expect(() =>
        validateCodeBlockConfig({
          language: "json",
          highlightLines: [0],
        }),
      ).toThrow(/greater than or equal to 1/);
    });
  });

  describe("SCENARIO block", () => {
    it("validates valid scenario config with 1-based annotations", () => {
      const config = validateScenarioBlockConfig({
        interactive: true,
        initialCandlesVisible: 15,
        showVolume: true,
        annotations: [
          {
            candleIndex: 5,
            text: "Bullish Engulfing pattern",
            type: "BUY_SIGNAL",
          },
          {
            candleIndex: 12,
            text: "Resistance level tested",
            type: "RESISTANCE",
          },
        ],
      });
      expect(config.interactive).toBe(true);
      expect(config.initialCandlesVisible).toBe(15);
      expect(config.annotations?.length).toBe(2);
      expect(config.annotations?.[0].candleIndex).toBe(5);
    });

    it("enforces initialCandlesVisible >= 1", () => {
      expect(() =>
        validateScenarioBlockConfig({
          interactive: false,
          initialCandlesVisible: 0,
        }),
      ).toThrow(/greater than or equal to 1/);
    });

    it("enforces 1-based indexing for candle annotations", () => {
      expect(() =>
        validateScenarioBlockConfig({
          interactive: true,
          initialCandlesVisible: 10,
          annotations: [{ candleIndex: 0, text: "At index zero" }],
        }),
      ).toThrow(/greater than or equal to 1/);
    });

    it("rejects empty annotation text", () => {
      expect(() =>
        validateScenarioBlockConfig({
          interactive: true,
          initialCandlesVisible: 10,
          annotations: [{ candleIndex: 1, text: "   " }],
        }),
      ).toThrow(/Annotation text must be between 1 and 255 characters/);
    });

    it("rejects unknown keys in annotation objects", () => {
      expect(() =>
        validateScenarioBlockConfig({
          interactive: true,
          initialCandlesVisible: 10,
          annotations: [
            { candleIndex: 1, text: "Valid", invalidKey: "disallowed" },
          ],
        }),
      ).toThrow(/Unexpected key "invalidKey"/);
    });
  });
});

describe("Learning Validators — Content Block Cross-Field Enforcement", () => {
  const validator = contentBlockValidator();

  it("validates a complete MARKDOWN block", () => {
    const input = {
      type: "MARKDOWN",
      orderIndex: 0,
      markdownContent: "## Introduction to Candlesticks\n\nCandles show OHLC.",
      config: { leadParagraph: true },
    };
    const block = validator.parse(input, "block");
    expect(block.type).toBe("MARKDOWN");
    expect(block.markdownContent).toContain("Introduction to Candlesticks");
    expect((block.config as MarkdownBlockConfig).leadParagraph).toBe(true);
  });

  it("rejects MARKDOWN block with scenarioId or empty content", () => {
    expect(() =>
      validator.parse(
        {
          type: "MARKDOWN",
          orderIndex: 0,
          markdownContent: "   ",
        },
        "block",
      ),
    ).toThrow(/Markdown content must not be empty/);

    expect(() =>
      validator.parse(
        {
          type: "MARKDOWN",
          orderIndex: 0,
          markdownContent: "Valid content",
          scenarioId: VALID_UUID_1,
        },
        "block",
      ),
    ).toThrow(/scenarioId must only be provided for SCENARIO blocks/);
  });

  it("validates a complete IMAGE block", () => {
    const input = {
      type: "IMAGE",
      orderIndex: 10,
      config: {
        url: "https://images.example.com/chart.png",
        altText: "Bullish candlestick chart",
      },
    };
    const block = validator.parse(input, "block");
    expect(block.type).toBe("IMAGE");
    expect((block.config as ImageBlockConfig).altText).toBe(
      "Bullish candlestick chart",
    );
  });

  it("rejects IMAGE block with non-null markdownContent or scenarioId", () => {
    expect(() =>
      validator.parse(
        {
          type: "IMAGE",
          orderIndex: 10,
          markdownContent: "Some text",
          config: {
            url: "https://images.example.com/chart.png",
            altText: "Alt text",
          },
        },
        "block",
      ),
    ).toThrow(/markdownContent must be null or omitted for IMAGE blocks/);

    expect(() =>
      validator.parse(
        {
          type: "IMAGE",
          orderIndex: 10,
          scenarioId: VALID_UUID_1,
          config: {
            url: "https://images.example.com/chart.png",
            altText: "Alt text",
          },
        },
        "block",
      ),
    ).toThrow(/scenarioId must only be provided for SCENARIO blocks/);
  });

  it("validates a complete SCENARIO block", () => {
    const input = {
      type: "SCENARIO",
      orderIndex: 20,
      scenarioId: VALID_UUID_1,
      markdownContent: "Observe how the candle closes above resistance.",
      config: {
        interactive: true,
        initialCandlesVisible: 10,
        showVolume: true,
      },
    };
    const block = validator.parse(input, "block");
    expect(block.type).toBe("SCENARIO");
    expect(block.scenarioId).toBe(VALID_UUID_1);
    expect((block.config as ScenarioBlockConfig).initialCandlesVisible).toBe(
      10,
    );
  });

  it("rejects SCENARIO block without scenarioId or without config", () => {
    expect(() =>
      validator.parse(
        {
          type: "SCENARIO",
          orderIndex: 20,
          config: { interactive: true, initialCandlesVisible: 5 },
        },
        "block",
      ),
    ).toThrow(/scenarioId is required for SCENARIO blocks/);

    expect(() =>
      validator.parse(
        {
          type: "SCENARIO",
          orderIndex: 20,
          scenarioId: VALID_UUID_1,
        },
        "block",
      ),
    ).toThrow(/Configuration is required for SCENARIO blocks/);
  });

  it("validates batchReplaceBlocksShape with a heterogeneous array of blocks", () => {
    const input = {
      blocks: [
        {
          type: "MARKDOWN",
          orderIndex: 0,
          markdownContent: "Text block",
        },
        {
          type: "IMAGE",
          orderIndex: 10,
          config: {
            url: "https://images.example.com/1.png",
            altText: "First Image",
          },
        },
        {
          type: "CALLOUT",
          orderIndex: 20,
          markdownContent: "Be careful at this level.",
          config: { variant: "WARNING" },
        },
        {
          type: "CODE",
          orderIndex: 30,
          markdownContent: 'console.log("hello");',
          config: { language: "typescript" },
        },
        {
          type: "SCENARIO",
          orderIndex: 40,
          scenarioId: VALID_UUID_2,
          config: {
            interactive: false,
            initialCandlesVisible: 20,
          },
        },
      ],
    };

    const parsed = parseShape(batchReplaceBlocksShape, input);
    expect(parsed.blocks.length).toBe(5);
    expect(parsed.blocks[0].type).toBe("MARKDOWN");
    expect(parsed.blocks[1].type).toBe("IMAGE");
    expect(parsed.blocks[2].type).toBe("CALLOUT");
    expect(parsed.blocks[3].type).toBe("CODE");
    expect(parsed.blocks[4].type).toBe("SCENARIO");
  });

  it("rejects batchReplaceBlocksShape when any block in array fails validation", () => {
    const input = {
      blocks: [
        {
          type: "MARKDOWN",
          orderIndex: 0,
          markdownContent: "Valid block",
        },
        {
          type: "IMAGE",
          orderIndex: 10,
          // Missing required config!
        },
      ],
    };

    expect(() => parseShape(batchReplaceBlocksShape, input)).toThrow(
      ValidationFailure,
    );
  });
});
