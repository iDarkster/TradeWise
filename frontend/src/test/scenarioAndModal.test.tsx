import { describe, it, expect, beforeEach, vi, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import "@testing-library/jest-dom/vitest";
import { Modal } from "../components/ui/Modal.js";
import { CandlestickPreviewChart } from "../components/charts/CandlestickPreviewChart.js";
import {
  prepareCandlestickPreviewData,
  type PreviewCandle,
} from "../components/charts/candlestickPreviewUtils.js";
import { adminScenarioApi } from "../features/admin/api/adminScenarioApi.js";
import { ScenarioSelector } from "../features/admin/components/ScenarioSelector.js";
import { ContentBlockEditorModal } from "../features/admin/components/ContentBlockEditorModal.js";
import { QuestionEditorModal } from "../features/admin/components/QuestionEditorModal.js";
import { AdminScenariosPage } from "../features/admin/pages/AdminScenariosPage.js";
import { AdminScenarioDetailPage } from "../features/admin/pages/AdminScenarioDetailPage.js";
import { ScenarioChart } from "../features/learning/components/ScenarioChart.js";
import { learningApi } from "../features/learning/api/learningApi.js";
import { QuizScenarioViewer } from "../features/quizzes/components/QuizScenarioViewer.js";
import { learnerQuizApi } from "../features/quizzes/api/learnerQuizApi.js";
import type {
  AdminScenarioDetail,
  AdminScenarioListResponse,
  LearnerScenarioDeliveryDto,
} from "../types/learning.js";

const mockScenariosList: AdminScenarioListResponse = {
  scenarios: [
    {
      id: "11111111-1111-4111-8111-111111111111",
      name: "Bullish Engulfing at Support",
      description: "Reversal setup",
      scenarioType: "REVERSAL",
      difficulty: "BEGINNER",
      generationType: "ADMIN_CREATED",
      timeframe: "15m",
      createdAt: "2026-01-01T00:00:00Z",
      updatedAt: "2026-01-01T00:00:00Z",
      candleCount: 5,
      referenceCount: 1,
    },
  ],
  pagination: { page: 1, limit: 10, total: 1, totalPages: 1 },
};

const mockScenarioDetail: AdminScenarioDetail = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Bullish Engulfing at Support",
  description: "Reversal setup",
  scenarioType: "REVERSAL",
  difficulty: "BEGINNER",
  generationType: "ADMIN_CREATED",
  timeframe: "15m",
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
  referenceCount: 1,
  references: { contentBlocks: 1, lessonLinks: 0, questions: 0 },
  candles: [
    {
      id: "c1",
      scenarioId: "11111111-1111-4111-8111-111111111111",
      sequenceIndex: 0,
      timestamp: "2026-01-01T09:15:00Z",
      open: 100,
      high: 105,
      low: 98,
      close: 104,
      volume: 1200,
    },
  ],
};

function renderWithQuery(ui: React.ReactElement, initialEntry = "/") {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialEntry]}>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("Modal UX & Scenario Management Frontend", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    document.body.style.overflow = "";
  });

  afterEach(() => {
    vi.restoreAllMocks();
    document.body.style.overflow = "";
  });

  it("Modal locks background scroll, keeps header/footer visible with long content, and restores overflow on close", () => {
    const onClose = vi.fn();
    const { rerender } = render(
      <Modal
        isOpen={true}
        onClose={onClose}
        size="lg"
        title="Long Dialog"
        footer={<button type="button">Save Changes</button>}
      >
        <div style={{ height: 2000 }}>Very tall content</div>
      </Modal>,
    );

    expect(document.body.style.overflow).toBe("hidden");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("Long Dialog")).toBeVisible();
    expect(screen.getByRole("button", { name: "Save Changes" })).toBeVisible();

    rerender(
      <Modal
        isOpen={false}
        onClose={onClose}
        title="Long Dialog"
        footer={<button type="button">Save Changes</button>}
      >
        <div>Closed</div>
      </Modal>,
    );
    expect(document.body.style.overflow).toBe("");
  });

  it("ScenarioSelector searches and selects a scenario by name/timeframe/candle count", async () => {
    const user = userEvent.setup();
    vi.spyOn(adminScenarioApi, "listScenarios").mockResolvedValue(mockScenariosList);
    const onChange = vi.fn();

    renderWithQuery(<ScenarioSelector value="" onChange={onChange} required />);

    await waitFor(() => {
      expect(screen.getByText("Bullish Engulfing at Support")).toBeInTheDocument();
    });
    expect(screen.getByText("15m")).toBeInTheDocument();
    expect(screen.getByText("5 candles")).toBeInTheDocument();

    await user.click(
      screen.getByRole("option", { name: /Bullish Engulfing at Support/i }),
    );
    expect(onChange).toHaveBeenCalledWith(
      "11111111-1111-4111-8111-111111111111",
    );
  });

  it("ContentBlockEditorModal uses ScenarioSelector for SCENARIO blocks", async () => {
    const user = userEvent.setup();
    vi.spyOn(adminScenarioApi, "listScenarios").mockResolvedValue(mockScenariosList);
    const onSave = vi.fn().mockResolvedValue(undefined);

    renderWithQuery(
      <ContentBlockEditorModal
        isOpen={true}
        onClose={vi.fn()}
        orderIndex={10}
        onSave={onSave}
      />,
    );

    await user.click(screen.getByRole("button", { name: "SCENARIO" }));
    await waitFor(() => {
      expect(screen.getByText("Bullish Engulfing at Support")).toBeInTheDocument();
    });

    await user.click(
      screen.getByRole("option", { name: /Bullish Engulfing at Support/i }),
    );
    await user.click(screen.getByRole("button", { name: "Add Block" }));

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "SCENARIO",
          scenarioId: "11111111-1111-4111-8111-111111111111",
        }),
      );
    });
  });

  it("QuestionEditorModal uses ScenarioSelector for optional quiz scenario", async () => {
    const user = userEvent.setup();
    vi.spyOn(adminScenarioApi, "listScenarios").mockResolvedValue(mockScenariosList);
    const onSave = vi.fn().mockResolvedValue(undefined);

    renderWithQuery(
      <QuestionEditorModal
        isOpen={true}
        onClose={vi.fn()}
        onSave={onSave}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText("Bullish Engulfing at Support")).toBeInTheDocument();
    });
    await user.click(
      screen.getByRole("option", { name: /Bullish Engulfing at Support/i }),
    );
    await user.type(screen.getByLabelText(/Question Prompt/i), "Read the chart");
    await user.type(screen.getByPlaceholderText("Option 1"), "A");
    await user.type(screen.getByPlaceholderText("Option 2"), "B");
    await user.type(screen.getByPlaceholderText("Option 3"), "C");
    await user.type(screen.getByPlaceholderText("Option 4"), "D");
    await user.click(screen.getByRole("button", { name: "Add Question" }));

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({
          scenarioId: "11111111-1111-4111-8111-111111111111",
        }),
      );
    });
  });

  it("AdminScenariosPage displays scenarios and shows clear error if deletion is blocked", async () => {
    const user = userEvent.setup();
    vi.spyOn(adminScenarioApi, "listScenarios").mockResolvedValue(mockScenariosList);
    vi.spyOn(adminScenarioApi, "deleteScenario").mockRejectedValue(
      new Error("Cannot delete scenario because it is currently referenced."),
    );
    vi.spyOn(window, "confirm").mockReturnValue(true);

    renderWithQuery(<AdminScenariosPage />);

    await waitFor(() => {
      expect(screen.getByText("Bullish Engulfing at Support")).toBeInTheDocument();
    });

    await user.click(screen.getByTitle("Delete scenario"));
    await waitFor(() => {
      expect(
        screen.getByText(/Cannot delete scenario because it is currently referenced/i),
      ).toBeInTheDocument();
    });
  });

  it("AdminScenarioDetailPage validates invalid OHLC before saving candles", async () => {
    const user = userEvent.setup();
    vi.spyOn(adminScenarioApi, "getScenario").mockResolvedValue(mockScenarioDetail);
    const replaceSpy = vi.spyOn(adminScenarioApi, "replaceCandles");

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/admin/scenarios/11111111-1111-4111-8111-111111111111"]}>
          <Routes>
            <Route path="/admin/scenarios/:id" element={<AdminScenarioDetailPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText(/Scenario: Bullish Engulfing at Support/i)).toBeInTheDocument();
    });

    const highInput = screen.getByLabelText("Candle 0 high");
    await user.clear(highInput);
    await user.type(highInput, "50"); // < open (100)

    await user.click(screen.getByRole("button", { name: /Save Candles/i }));
    expect(
      await screen.findByText(/Row 1: High \(50\) must be >= max\(Open, Close\)/i),
    ).toBeInTheDocument();
    expect(replaceSpy).not.toHaveBeenCalled();
  });
});

describe("CandlestickPreviewChart & Live Candle Authoring Regression", () => {
  const makeFiveCandles = (): PreviewCandle[] =>
    Array.from({ length: 5 }, (_, i) => ({
      sequenceIndex: i,
      timestamp: new Date(
        Date.UTC(2026, 0, 1, 9, 15) + i * 15 * 60 * 1000,
      ).toISOString(),
      open: 100 + i,
      high: 105 + i,
      low: 98 + i,
      close: 103 + i,
      volume: 1000 + i * 100,
    }));

  it("1. renders 5 valid candles without validation issues", () => {
    const five = makeFiveCandles();
    const prepared = prepareCandlestickPreviewData(five);
    expect(prepared.validCandles).toHaveLength(5);
    expect(prepared.issues).toHaveLength(0);
    expect(prepared.hasOutOfOrderTimestamps).toBe(false);

    render(<CandlestickPreviewChart candles={five} />);
    expect(
      screen.getByTestId("candlestick-preview-canvas-host"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("2 & 3. adding a 6th candle and editing its values preserves and updates the chart", () => {
    const five = makeFiveCandles();
    const { rerender } = render(<CandlestickPreviewChart candles={five} />);

    const six: PreviewCandle[] = [
      ...five,
      {
        sequenceIndex: 5,
        timestamp: "2026-01-01T10:30:00Z",
        open: 105,
        high: 112,
        low: 104,
        close: 110,
        volume: 1500,
      },
    ];
    rerender(<CandlestickPreviewChart candles={six} />);
    expect(
      screen.getByTestId("candlestick-preview-canvas-host"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    const editedSix = six.map((c, idx) =>
      idx === 5 ? { ...c, high: 120, close: 118 } : c,
    );
    rerender(<CandlestickPreviewChart candles={editedSix} />);
    expect(
      screen.getByTestId("candlestick-preview-canvas-host"),
    ).toBeInTheDocument();
    expect(prepareCandlestickPreviewData(editedSix).validCandles[5]?.close).toBe(
      118,
    );
  });

  it("4, 5 & 6. editing an existing candle, deleting a candle, and reordering candles update preview", () => {
    const five = makeFiveCandles();
    const { rerender } = render(<CandlestickPreviewChart candles={five} />);

    // Edit candle 0
    const edited = five.map((c, i) =>
      i === 0 ? { ...c, high: 115, close: 112 } : c,
    );
    rerender(<CandlestickPreviewChart candles={edited} />);
    expect(prepareCandlestickPreviewData(edited).validCandles[0]?.close).toBe(
      112,
    );

    // Delete candle 2
    const deleted = edited.filter((_, i) => i !== 2);
    rerender(<CandlestickPreviewChart candles={deleted} />);
    expect(prepareCandlestickPreviewData(deleted).validCandles).toHaveLength(4);

    // Reorder candles (swap 0 and 1 sequenceIndex while keeping timestamps valid)
    const reordered = [
      { ...deleted[1]!, sequenceIndex: 0 },
      { ...deleted[0]!, sequenceIndex: 1 },
      ...deleted.slice(2),
    ];
    rerender(<CandlestickPreviewChart candles={reordered} />);
    const prepared = prepareCandlestickPreviewData(reordered);
    expect(prepared.validCandles).toHaveLength(4);
    expect(prepared.validCandles[0]!.timeSec).toBeLessThan(
      prepared.validCandles[1]!.timeSec,
    );
  });

  it("7. sorts out-of-order timestamps chronologically and shows informational notice", () => {
    const five = makeFiveCandles();
    // 6th candle has an earlier timestamp than the preceding 5 candles
    const withEarlier = [
      ...five,
      {
        sequenceIndex: 5,
        timestamp: "2026-01-01T08:00:00Z",
        open: 95,
        high: 99,
        low: 94,
        close: 98,
        volume: 800,
      },
    ];

    const prepared = prepareCandlestickPreviewData(withEarlier);
    expect(prepared.hasOutOfOrderTimestamps).toBe(true);
    expect(prepared.issues).toHaveLength(0);
    expect(prepared.validCandles).toHaveLength(6);
    for (let i = 1; i < prepared.validCandles.length; i++) {
      expect(prepared.validCandles[i]!.timeSec).toBeGreaterThan(
        prepared.validCandles[i - 1]!.timeSec,
      );
    }

    render(<CandlestickPreviewChart candles={withEarlier} />);
    expect(
      screen.getByTestId("candlestick-preview-canvas-host"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/displayed in chronological timestamp order/i),
    ).toBeInTheDocument();
  });

  it("8. flags duplicate timestamps clearly without crashing the chart", () => {
    const five = makeFiveCandles();
    const withDuplicate: PreviewCandle[] = [
      ...five,
      {
        ...five[4]!,
        sequenceIndex: 5,
      },
    ];

    const prepared = prepareCandlestickPreviewData(withDuplicate);
    expect(prepared.validCandles).toHaveLength(5);
    expect(prepared.issues.some((m) => /Duplicate timestamp/i.test(m))).toBe(
      true,
    );

    render(<CandlestickPreviewChart candles={withDuplicate} />);
    expect(screen.getByRole("alert")).toHaveTextContent(/Duplicate timestamp/i);
    expect(
      screen.getByTestId("candlestick-preview-canvas-host"),
    ).toBeInTheDocument();
  });

  it("9. invalid OHLC values do not crash the preview and preserve valid candles", () => {
    const five = makeFiveCandles();
    const withOneInvalid = five.map((c, i) =>
      i === 2 ? { ...c, high: 50 } : c,
    );

    const prepared = prepareCandlestickPreviewData(withOneInvalid);
    expect(prepared.validCandles).toHaveLength(4);
    expect(prepared.issues).toHaveLength(1);

    render(<CandlestickPreviewChart candles={withOneInvalid} />);
    expect(screen.getByRole("alert")).toHaveTextContent(
      /Candle #3: High \(50\) must be >= max\(Open, Close\)/i,
    );
    expect(
      screen.getByTestId("candlestick-preview-canvas-host"),
    ).toBeInTheDocument();
  });

  it("10. empty candles display a clear empty state", () => {
    render(<CandlestickPreviewChart candles={[]} />);
    expect(
      screen.getByText(/Add at least one candle to preview the scenario chart/i),
    ).toBeInTheDocument();
    expect(
      screen.queryByTestId("candlestick-preview-canvas-host"),
    ).not.toBeInTheDocument();
  });

  it("AdminScenarioDetailPage adds 6th candle with strictly later UTC timestamp and updates live preview", async () => {
    const user = userEvent.setup();
    const fiveDetail: AdminScenarioDetail = {
      id: "22222222-2222-4222-8222-222222222222",
      name: "Five Candle Test",
      description: "Live preview test",
      scenarioType: "BREAKOUT",
      difficulty: "BEGINNER",
      generationType: "ADMIN_CREATED",
      timeframe: "15m",
      createdAt: "2026-01-01T00:00:00Z",
      updatedAt: "2026-01-01T00:00:00Z",
      referenceCount: 0,
      references: { contentBlocks: 0, lessonLinks: 0, questions: 0 },
      candles: makeFiveCandles().map((c, idx) => ({
        id: `c-${idx}`,
        scenarioId: "22222222-2222-4222-8222-222222222222",
        sequenceIndex: c.sequenceIndex,
        timestamp: String(c.timestamp),
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
        volume: c.volume ?? 1000,
      })),
    };

    vi.spyOn(adminScenarioApi, "getScenario").mockResolvedValue(fiveDetail);

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/admin/scenarios/22222222-2222-4222-8222-222222222222"]}>
          <Routes>
            <Route path="/admin/scenarios/:id" element={<AdminScenarioDetailPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText(/Scenario: Five Candle Test/i)).toBeInTheDocument();
    });

    // Add 1 more candle (6th candle)
    await user.click(screen.getByRole("button", { name: "Add Candle" }));

    const ts5 = (screen.getByLabelText("Candle 4 timestamp") as HTMLInputElement).value;
    const ts6 = (screen.getByLabelText("Candle 5 timestamp") as HTMLInputElement).value;
    expect(ts5).toBe("2026-01-01T10:15");
    expect(ts6).toBe("2026-01-01T10:30");

    // Edit 6th candle OHLC and verify chart host stays mounted with no error alert
    const close6 = screen.getByLabelText("Candle 5 close");
    await user.clear(close6);
    await user.type(close6, "108.5");

    expect(
      screen.getByTestId("candlestick-preview-canvas-host"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("M2 Embedded ScenarioChart & M3 QuizScenarioViewer Regression", () => {
  const makeLearnerDelivery = (
    overrides?: Partial<LearnerScenarioDeliveryDto>,
  ): LearnerScenarioDeliveryDto => ({
    metadata: {
      id: "33333333-3333-4333-8333-333333333333",
      name: "Embedded Breakout",
      description: "Breakout setup instructions",
      scenarioType: "BREAKOUT",
      difficulty: "BEGINNER",
      timeframe: "15m",
      totalCandles: 5,
    },
    interaction: {
      interactive: true,
      initialCandlesVisible: 3,
      showVolume: true,
    },
    instructions: "Watch the volume spike on candle 5.",
    annotations: [
      { candleIndex: 4, text: "Breakout confirmation", type: "BUY_SIGNAL" },
    ],
    candles: Array.from({ length: 5 }, (_, i) => ({
      sequenceIndex: i,
      timestamp: new Date(
        Date.UTC(2026, 0, 1, 9, 15) + i * 15 * 60 * 1000,
      ).toISOString(),
      open: 100 + i,
      high: 106 + i,
      low: 98 + i,
      close: 104 + i,
      volume: 1000 + i * 200,
    })),
    ...overrides,
  });

  function renderWithClient(ui: React.ReactElement) {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    return render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>{ui}</MemoryRouter>
      </QueryClientProvider>,
    );
  }

  it("loads learner scenario candles, renders container without blank spacer, and supports stepping", async () => {
    const user = userEvent.setup();
    vi.spyOn(learningApi, "getLessonScenarioData").mockResolvedValue(
      makeLearnerDelivery(),
    );

    renderWithClient(
      <ScenarioChart
        lessonId="lesson-1"
        scenarioId="33333333-3333-4333-8333-333333333333"
      />,
    );

    expect(
      screen.getByText(/Loading interactive scenario chart/i),
    ).toBeInTheDocument();

    const container = await screen.findByTestId("scenario-chart-container");
    expect(container).toBeInTheDocument();
    // Ensure no legacy .chartCanvas spacer div exists inside container
    expect(container.children).toHaveLength(0);
    expect(screen.getByText("Embedded Breakout")).toBeInTheDocument();
    expect(screen.getByText("Candle 3 of 5")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Show All/i }));
    expect(screen.getByText("Candle 5 of 5")).toBeInTheDocument();
    expect(screen.getByText(/Breakout confirmation/i)).toBeInTheDocument();
  });

  it("handles out-of-order timestamps and flags invalid/empty candle data cleanly", async () => {
    const base = makeLearnerDelivery();
    // Reverse order of candles
    const outOfOrder = makeLearnerDelivery({
      candles: [...base.candles].reverse(),
    });
    vi.spyOn(learningApi, "getLessonScenarioData").mockResolvedValueOnce(
      outOfOrder,
    );

    renderWithClient(
      <ScenarioChart
        lessonId="lesson-2"
        scenarioId="33333333-3333-4333-8333-333333333333"
      />,
    );

    const container = await screen.findByTestId("scenario-chart-container");
    expect(container).toBeInTheDocument();
    expect(screen.getByText("Candle 3 of 5")).toBeInTheDocument();

    // Empty candles
    vi.spyOn(learningApi, "getLessonScenarioData").mockResolvedValueOnce(
      makeLearnerDelivery({ candles: [], metadata: { ...base.metadata, totalCandles: 0 } }),
    );

    renderWithClient(
      <ScenarioChart
        lessonId="lesson-3"
        scenarioId="33333333-3333-4333-8333-333333333333"
      />,
    );

    expect(
      await screen.findByText(/No valid candles available for this scenario/i),
    ).toBeInTheDocument();
  });

  it("M3 QuizScenarioViewer renders scenario metadata and chart container", async () => {
    vi.spyOn(learnerQuizApi, "getAttemptQuestionScenario").mockResolvedValue(
      makeLearnerDelivery(),
    );

    renderWithClient(
      <QuizScenarioViewer attemptId="attempt-1" questionId="question-1" />,
    );

    expect(screen.getByText(/Loading scenario chart/i)).toBeInTheDocument();
    const quizHost = await screen.findByTestId("quiz-scenario-chart-container");
    expect(quizHost).toBeInTheDocument();
    expect(screen.getByText("Embedded Breakout")).toBeInTheDocument();
  });
});
