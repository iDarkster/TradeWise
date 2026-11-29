import { describe, it, expect, beforeEach, vi, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import "@testing-library/jest-dom/vitest";
import { useAuthStore } from "../stores/authStore.js";
import { learningApi } from "../features/learning/api/learningApi.js";
import { MarkdownRenderer } from "../features/learning/components/MarkdownRenderer.js";
import { ContentBlockRenderer } from "../features/learning/components/ContentBlockRenderer.js";
import { ProgressCard } from "../features/learning/components/ProgressCard.js";
import { LearningCataloguePage } from "../features/learning/pages/LearningCataloguePage.js";
import { ModuleDetailPage } from "../features/learning/pages/ModuleDetailPage.js";
import { LessonPage } from "../features/learning/pages/LessonPage.js";
import { ScenarioChart } from "../features/learning/components/ScenarioChart.js";
import type {
  LearnerCatalogueResult,
  LearnerLessonDetail,
  LearnerModuleDetail,
  LearnerProgressOverview,
  LearnerScenarioDeliveryDto,
  ResumeLearningDto,
} from "../types/learning.js";
import type { AccountView } from "../types/auth.js";

const mockUser: AccountView = {
  id: "user-123",
  email: "student@tradewise.test",
  username: "student_one",
  fullName: "Student One",
  avatarUrl: null,
  role: "USER",
  status: "ACTIVE",
  createdAt: "2026-01-01T00:00:00.000Z",
  lastLoginAt: "2026-01-02T10:00:00.000Z",
  lastActivityAt: "2026-01-02T10:05:00.000Z",
};

const mockCatalogue: LearnerCatalogueResult = {
  modules: [
    {
      id: "mod-1",
      slug: "intro-technical-analysis",
      title: "Introduction to Technical Analysis",
      description: "Learn how charts reflect market psychology and price action.",
      orderIndex: 10,
      publishedAt: "2026-01-01T00:00:00.000Z",
      lessonCount: 3,
      completedLessonCount: 1,
    },
    {
      id: "mod-2",
      slug: "support-and-resistance",
      title: "Support and Resistance Masterclass",
      description: "Master key horizontal and dynamic support/resistance levels.",
      orderIndex: 20,
      publishedAt: "2026-01-02T00:00:00.000Z",
      lessonCount: 2,
      completedLessonCount: 2,
    },
  ],
  pagination: { page: 1, limit: 10, total: 2, totalPages: 1 },
};

const mockModuleDetail: LearnerModuleDetail = {
  id: "mod-1",
  slug: "intro-technical-analysis",
  title: "Introduction to Technical Analysis",
  description: "Learn how charts reflect market psychology and price action.",
  orderIndex: 10,
  publishedAt: "2026-01-01T00:00:00.000Z",
  totalLessons: 2,
  completedLessons: 1,
  lessons: [
    {
      id: "less-1",
      slug: "candlestick-anatomy",
      title: "Understanding Candlestick Anatomy",
      summary: "Highs, lows, opens, and closes explained.",
      durationMinutes: 8,
      orderIndex: 10,
      isCompleted: true,
    },
    {
      id: "less-2",
      slug: "chart-patterns",
      title: "Bullish Reversal Patterns",
      summary: "Hammer and bullish engulfing setups.",
      durationMinutes: 12,
      orderIndex: 20,
      isCompleted: false,
    },
  ],
};

const mockLessonDetail: LearnerLessonDetail = {
  id: "less-1",
  slug: "candlestick-anatomy",
  title: "Understanding Candlestick Anatomy",
  summary: "Highs, lows, opens, and closes explained.",
  durationMinutes: 8,
  orderIndex: 10,
  isCompleted: false,
  module: {
    id: "mod-1",
    slug: "intro-technical-analysis",
    title: "Introduction to Technical Analysis",
  },
  contentBlocks: [
    {
      id: "block-1",
      type: "MARKDOWN",
      orderIndex: 10,
      markdownContent: "## Introduction\n\nA candlestick tells a complete four-part story.",
      config: { leadParagraph: true },
      scenarioId: null,
    },
    {
      id: "block-2",
      type: "CALLOUT",
      orderIndex: 20,
      markdownContent: "Always wait for candle close before taking a position.",
      config: { variant: "TIP", title: "Pro Tip" },
      scenarioId: null,
    },
    {
      id: "block-3",
      type: "CODE",
      orderIndex: 30,
      markdownContent: "def is_bullish(open_p, close_p):\n    return close_p > open_p",
      config: { language: "python", showLineNumbers: true },
      scenarioId: null,
    },
  ],
};

const mockOverview: LearnerProgressOverview = {
  modules: [
    {
      moduleId: "mod-1",
      moduleTitle: "Introduction to Technical Analysis",
      moduleSlug: "intro-technical-analysis",
      totalPublishedLessons: 2,
      completedLessons: 1,
      isCompleted: false,
    },
  ],
  totalPublishedLessons: 2,
  totalCompletedLessons: 1,
  overallCompletionPercentage: 50,
};

const mockResume: ResumeLearningDto = {
  lesson: {
    id: "less-2",
    slug: "chart-patterns",
    title: "Bullish Reversal Patterns",
    orderIndex: 20,
    durationMinutes: 12,
  },
  module: {
    id: "mod-1",
    slug: "intro-technical-analysis",
    title: "Introduction to Technical Analysis",
    orderIndex: 10,
  },
  progressStatus: "IN_PROGRESS",
};

const mockScenarioDelivery: LearnerScenarioDeliveryDto = {
  metadata: {
    id: "scen-1",
    name: "Bullish Engulfing Pattern",
    description: "Identify the bullish engulfing candle bouncing from support.",
    scenarioType: "REVERSAL",
    difficulty: "BEGINNER",
    timeframe: "15m",
    totalCandles: 3,
  },
  interaction: {
    interactive: true,
    initialCandlesVisible: 2,
    showVolume: true,
  },
  instructions: "Examine the second candle overtaking the first candle's body.",
  annotations: [
    {
      candleIndex: 1,
      text: "Bullish engulfing candle confirms strong buying pressure.",
      type: "BUY_SIGNAL",
    },
  ],
  candles: [
    {
      sequenceIndex: 0,
      timestamp: "2026-01-01T09:15:00.000Z",
      open: 100,
      high: 102,
      low: 98,
      close: 99,
      volume: 1500,
    },
    {
      sequenceIndex: 1,
      timestamp: "2026-01-01T09:30:00.000Z",
      open: 98.5,
      high: 105,
      low: 98,
      close: 104,
      volume: 3500,
    },
    {
      sequenceIndex: 2,
      timestamp: "2026-01-01T09:45:00.000Z",
      open: 104,
      high: 107,
      low: 103,
      close: 106.5,
      volume: 2200,
    },
  ],
};

function renderWithClient(ui: React.ReactElement, initialPath = "/") {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
    },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialPath]}>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("Learning Management — Learner Frontend", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.getState().setAuth(mockUser);
  });

  afterEach(() => {
    useAuthStore.getState().clearAuth();
    vi.restoreAllMocks();
  });

  /* ------------------------------------------------------------------------ */
  /* Markdown Renderer                                                        */
  /* ------------------------------------------------------------------------ */

  describe("MarkdownRenderer", () => {
    it("renders headings, paragraphs, lists, and inline styles", () => {
      const md = "# Title\n## Subtitle\n\nThis is **bold** and *italic* and `code`.\n\n- Item 1\n- Item 2";
      render(<MarkdownRenderer content={md} />);

      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Title");
      expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Subtitle");
      expect(screen.getByText("bold")).toBeInTheDocument();
      expect(screen.getByText("italic")).toBeInTheDocument();
      expect(screen.getByText("code")).toBeInTheDocument();
      expect(screen.getByText("Item 1")).toBeInTheDocument();
      expect(screen.getByText("Item 2")).toBeInTheDocument();
    });

    it("renders links safely with target blank", () => {
      const md = "Check out [Google](https://google.com) for charts.";
      render(<MarkdownRenderer content={md} />);

      const link = screen.getByRole("link", { name: "Google" });
      expect(link).toHaveAttribute("href", "https://google.com");
      expect(link).toHaveAttribute("target", "_blank");
      expect(link).toHaveAttribute("rel", "noopener noreferrer");
    });
  });

  /* ------------------------------------------------------------------------ */
  /* Content Block Renderer (All 6 Types)                                     */
  /* ------------------------------------------------------------------------ */

  describe("ContentBlockRenderer", () => {
    it("renders MARKDOWN block", () => {
      render(
        <ContentBlockRenderer
          type="MARKDOWN"
          markdownContent="Educational body copy"
          config={{ leadParagraph: true }}
        />,
      );
      expect(screen.getByText("Educational body copy")).toBeInTheDocument();
    });

    it("renders CALLOUT block with variant and title", () => {
      render(
        <ContentBlockRenderer
          type="CALLOUT"
          markdownContent="Watch out for false breakouts."
          config={{ variant: "WARNING", title: "Risk Warning" }}
        />,
      );
      expect(screen.getByText("Risk Warning")).toBeInTheDocument();
      expect(screen.getByText("Watch out for false breakouts.")).toBeInTheDocument();
    });

    it("renders IMAGE block with alt text and caption", () => {
      render(
        <ContentBlockRenderer
          type="IMAGE"
          config={{
            url: "https://example.com/candle.png",
            altText: "Candlestick illustration",
            caption: "Figure 1.1",
          }}
        />,
      );
      const img = screen.getByAltText("Candlestick illustration");
      expect(img).toHaveAttribute("src", "https://example.com/candle.png");
      expect(screen.getByText("Figure 1.1")).toBeInTheDocument();
    });

    it("renders VIDEO block with responsive iframe", () => {
      render(
        <ContentBlockRenderer
          type="VIDEO"
          config={{
            provider: "YOUTUBE",
            embedUrl: "https://www.youtube.com/embed/xyz",
            title: "Lesson Video",
          }}
        />,
      );
      const iframe = screen.getByTitle("Lesson Video");
      expect(iframe).toHaveAttribute("src", "https://www.youtube.com/embed/xyz");
    });

    it("renders CODE block with copy button and language", () => {
      render(
        <ContentBlockRenderer
          type="CODE"
          markdownContent="const x = 42;"
          config={{ language: "typescript", showLineNumbers: true }}
        />,
      );
      expect(screen.getByText("typescript")).toBeInTheDocument();
      expect(screen.getByText("const x = 42;")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /copy/i })).toBeInTheDocument();
    });

    it("renders SCENARIO block invoking ScenarioChart", async () => {
      vi.spyOn(learningApi, "getLessonScenarioData").mockResolvedValueOnce(mockScenarioDelivery);

      renderWithClient(
        <ContentBlockRenderer
          type="SCENARIO"
          lessonId="less-1"
          scenarioId="scen-1"
          markdownContent="Instructions for this scenario"
        />,
      );

      await waitFor(() => {
        expect(screen.getByText("Bullish Engulfing Pattern")).toBeInTheDocument();
      });
      expect(screen.getByText("BEGINNER")).toBeInTheDocument();
      expect(screen.getByText("15m")).toBeInTheDocument();
    });
  });

  /* ------------------------------------------------------------------------ */
  /* Progress Card                                                            */
  /* ------------------------------------------------------------------------ */

  describe("ProgressCard", () => {
    it("renders learner journey completion percentage and resume link", async () => {
      vi.spyOn(learningApi, "getProgressOverview").mockResolvedValueOnce(mockOverview);
      vi.spyOn(learningApi, "getResumeLesson").mockResolvedValueOnce(mockResume);

      renderWithClient(<ProgressCard />);

      await waitFor(() => {
        expect(screen.getByText(/1 of 2 lessons completed/i)).toBeInTheDocument();
      });
      expect(screen.getByText("Bullish Reversal Patterns")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /resume/i })).toBeInTheDocument();
    });
  });

  /* ------------------------------------------------------------------------ */
  /* Learning Catalogue Page                                                  */
  /* ------------------------------------------------------------------------ */

  describe("LearningCataloguePage", () => {
    it("loads and displays published module cards with metadata", async () => {
      vi.spyOn(learningApi, "getCatalogue").mockResolvedValueOnce(mockCatalogue);
      vi.spyOn(learningApi, "getProgressOverview").mockResolvedValueOnce(mockOverview);
      vi.spyOn(learningApi, "getResumeLesson").mockResolvedValueOnce(mockResume);

      renderWithClient(<LearningCataloguePage />);

      await waitFor(() => {
        expect(screen.getByText("Introduction to Technical Analysis")).toBeInTheDocument();
      });
      expect(screen.getByText("Support and Resistance Masterclass")).toBeInTheDocument();
      expect(screen.getByText("3 lessons")).toBeInTheDocument();
      expect(screen.getByText("Completed")).toBeInTheDocument();
    });

    it("filters modules when search query is entered", async () => {
      const user = userEvent.setup();
      const getCatalogueSpy = vi.spyOn(learningApi, "getCatalogue").mockResolvedValue(mockCatalogue);

      renderWithClient(<LearningCataloguePage />);

      await waitFor(() => {
        expect(screen.getByText("Introduction to Technical Analysis")).toBeInTheDocument();
      });

      const searchInput = screen.getByPlaceholderText(/search modules/i);
      await user.type(searchInput, "Support");

      await waitFor(() => {
        expect(getCatalogueSpy).toHaveBeenCalledWith(
          expect.objectContaining({ search: "Support" }),
        );
      });
    });
  });

  /* ------------------------------------------------------------------------ */
  /* Module Detail Page                                                       */
  /* ------------------------------------------------------------------------ */

  describe("ModuleDetailPage", () => {
    it("renders syllabus with ordered lessons and completion status", async () => {
      vi.spyOn(learningApi, "getModuleDetail").mockResolvedValueOnce(mockModuleDetail);

      renderWithClient(
        <Routes>
          <Route path="/learning/modules/:idOrSlug" element={<ModuleDetailPage />} />
        </Routes>,
        "/learning/modules/intro-technical-analysis",
      );

      await waitFor(() => {
        expect(screen.getByText("Introduction to Technical Analysis")).toBeInTheDocument();
      });
      expect(screen.getByText("Understanding Candlestick Anatomy")).toBeInTheDocument();
      expect(screen.getByText("Bullish Reversal Patterns")).toBeInTheDocument();
      expect(screen.getByText("8 min")).toBeInTheDocument();
      expect(screen.getByText("12 min")).toBeInTheDocument();
    });
  });

  /* ------------------------------------------------------------------------ */
  /* Lesson Page & Completion Flow                                            */
  /* ------------------------------------------------------------------------ */

  describe("LessonPage", () => {
    it("renders lesson content and allows marking as complete", async () => {
      const user = userEvent.setup();
      vi.spyOn(learningApi, "getLessonDetail").mockResolvedValue(mockLessonDetail);
      vi.spyOn(learningApi, "getModuleDetail").mockResolvedValue(mockModuleDetail);
      const completeSpy = vi.spyOn(learningApi, "completeLesson").mockResolvedValueOnce({
        lessonId: "less-1",
        lessonTitle: "Understanding Candlestick Anatomy",
        lessonSlug: "candlestick-anatomy",
        moduleId: "mod-1",
        moduleTitle: "Introduction to Technical Analysis",
        moduleSlug: "intro-technical-analysis",
        status: "COMPLETED",
        completedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });

      renderWithClient(
        <Routes>
          <Route path="/learning/lessons/:id" element={<LessonPage />} />
        </Routes>,
        "/learning/lessons/less-1",
      );

      await waitFor(() => {
        expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
          "Understanding Candlestick Anatomy",
        );
      });

      expect(screen.getByText("Pro Tip")).toBeInTheDocument();
      expect(screen.getByText("def is_bullish(open_p, close_p):")).toBeInTheDocument();

      const completeBtn = screen.getByRole("button", { name: /mark as complete/i });
      await user.click(completeBtn);

      expect(completeSpy).toHaveBeenCalledWith("less-1");
    });
  });

  /* ------------------------------------------------------------------------ */
  /* Scenario Chart Interactivity                                             */
  /* ------------------------------------------------------------------------ */

  describe("ScenarioChart", () => {
    it("renders scenario controls and steps through candles", async () => {
      const user = userEvent.setup();
      vi.spyOn(learningApi, "getLessonScenarioData").mockResolvedValueOnce(mockScenarioDelivery);

      renderWithClient(
        <ScenarioChart
          lessonId="less-1"
          scenarioId="scen-1"
          config={{ interactive: true, initialCandlesVisible: 2, showVolume: true }}
        />,
      );

      await waitFor(() => {
        expect(screen.getByText("Bullish Engulfing Pattern")).toBeInTheDocument();
      });

      expect(screen.getByText("Candle 2 of 3")).toBeInTheDocument();

      const nextCandleBtn = screen.getByRole("button", { name: /next candle/i });
      await user.click(nextCandleBtn);

      expect(screen.getByText("Candle 3 of 3")).toBeInTheDocument();
    });
  });
});
