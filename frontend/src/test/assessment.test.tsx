import { describe, it, expect, beforeEach, vi, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import "@testing-library/jest-dom/vitest";
import { adminQuizApi } from "../features/admin/api/adminQuizApi.js";
import { learnerQuizApi } from "../features/quizzes/api/learnerQuizApi.js";
import { QuestionEditorModal } from "../features/admin/components/QuestionEditorModal.js";
import { AdminQuizDetailPage } from "../features/admin/pages/AdminQuizDetailPage.js";
import { LessonQuizCard } from "../features/quizzes/components/LessonQuizCard.js";
import { QuizAttemptPage } from "../features/quizzes/pages/QuizAttemptPage.js";
import { QuizResultsPage } from "../features/quizzes/pages/QuizResultsPage.js";
import type {
  AdminQuizDetail,
  LearnerAttemptResult,
  LearnerAttemptState,
  LearnerLessonQuizSummary,
} from "../types/assessment.js";

function createWrapper(initialEntry = "/") {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });

  return function Wrapper({ children }: { children: React.ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[initialEntry]}>{children}</MemoryRouter>
      </QueryClientProvider>
    );
  };
}

describe("M3 Assessment Frontend", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("QuestionEditorModal enforces 4 non-empty options and saves with 1 correct option", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();

    render(
      <QuestionEditorModal
        isOpen={true}
        onClose={onClose}
        onSave={onSave}
      />,
      { wrapper: createWrapper() },
    );

    await user.type(screen.getByLabelText(/Question Prompt/i), "What is a Doji?");
    await user.type(screen.getByPlaceholderText("Option 1"), "Indecision candle");
    await user.type(screen.getByPlaceholderText("Option 2"), "Strong uptrend");
    await user.type(screen.getByPlaceholderText("Option 3"), "Gap up");
    await user.type(screen.getByPlaceholderText("Option 4"), "Dividend");
    await user.click(screen.getByLabelText("Mark option 1 as correct"));
    await user.click(screen.getByRole("button", { name: /Add Question/i }));

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledTimes(1);
    });

    const payload = onSave.mock.calls[0]![0];
    expect(payload.options).toHaveLength(4);
    expect(payload.options.filter((o: { isCorrect: boolean }) => o.isCorrect)).toHaveLength(1);
    expect(payload.options[0].isCorrect).toBe(true);
  });

  it("AdminQuizDetailPage shows immutable banner and replacement action for PUBLISHED quiz", async () => {
    const publishedQuiz: AdminQuizDetail = {
      id: "quiz-1",
      lessonId: "lesson-1",
      title: "Published Price Action Quiz",
      description: "Test",
      passingScore: 70,
      timeLimitSeconds: 600,
      xpReward: 50,
      status: "PUBLISHED",
      isCurrent: true,
      replacedByQuizId: null,
      publishedAt: "2026-12-01T00:00:00Z",
      createdAt: "2026-12-01T00:00:00Z",
      updatedAt: "2026-12-01T00:00:00Z",
      attemptCount: 2,
      xpAwardCount: 1,
      lesson: {
        id: "lesson-1",
        title: "Lesson 1",
        slug: "lesson-1",
        status: "PUBLISHED",
        module: { id: "mod-1", title: "Mod 1", slug: "mod-1", status: "PUBLISHED" },
      },
      createdBy: { id: "u1", email: "a@b.com", profile: null },
      updatedBy: { id: "u1", email: "a@b.com", profile: null },
      questions: [],
    };

    vi.spyOn(adminQuizApi, "getQuiz").mockResolvedValue(publishedQuiz);

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/admin/quizzes/quiz-1"]}>
          <Routes>
            <Route path="/admin/quizzes/:id" element={<AdminQuizDetailPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText(/Immutable Assessment/i)).toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: /Create Replacement Draft/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Save Quiz Configuration/i })).not.toBeInTheDocument();
  });

  it("LessonQuizCard displays quiz metadata, XP badge, and Start Quiz button", async () => {
    const summary: LearnerLessonQuizSummary = {
      quiz: {
        id: "quiz-1",
        lessonId: "lesson-1",
        title: "Candlestick Quiz",
        description: "Verify your skills",
        passingScore: 70,
        timeLimitSeconds: 600,
        xpReward: 100,
        questionCount: 5,
        totalPoints: 25,
      },
      learnerSummary: {
        activeAttemptId: null,
        activeAttemptExpiresAt: null,
        attemptCount: 0,
        hasPassed: false,
        bestScore: null,
        latestScore: null,
        xpEarnedForLesson: false,
        xpAmountEarned: 0,
      },
    };

    vi.spyOn(learnerQuizApi, "getLessonQuiz").mockResolvedValue(summary);

    const Wrapper = createWrapper();
    render(<LessonQuizCard lessonId="lesson-1" />, { wrapper: Wrapper });

    await waitFor(() => {
      expect(screen.getByText("Candlestick Quiz")).toBeInTheDocument();
    });
    expect(screen.getByText("+100 XP on Pass")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Start Quiz/i })).toBeInTheDocument();
  });

  it("QuizAttemptPage renders questions, autosaves answer, and submits", async () => {
    const user = userEvent.setup();
    const now = new Date();
    const attemptState: LearnerAttemptState = {
      id: "att-1",
      quizId: "quiz-1",
      quizTitle: "Candlestick Quiz",
      lessonId: "lesson-1",
      passingScore: 70,
      timeLimitSeconds: 600,
      xpReward: 100,
      status: "IN_PROGRESS",
      startedAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + 600_000).toISOString(),
      submittedAt: null,
      abandonedAt: null,
      autoSubmitted: false,
      serverNow: now.toISOString(),
      questions: [
        {
          id: "q-1",
          questionText: "Which candle has no real body?",
          type: "SINGLE_CHOICE",
          orderIndex: 10,
          points: 5,
          scenarioId: null,
          options: [
            { id: "o-1", optionText: "Doji", orderIndex: 0 },
            { id: "o-2", optionText: "Marubozu", orderIndex: 1 },
            { id: "o-3", optionText: "Hammer", orderIndex: 2 },
            { id: "o-4", optionText: "Engulfing", orderIndex: 3 },
          ],
        },
      ],
      answers: [],
    };

    vi.spyOn(learnerQuizApi, "getAttempt").mockResolvedValue(attemptState);
    const saveSpy = vi.spyOn(learnerQuizApi, "saveAnswers").mockResolvedValue(attemptState);
    const submitSpy = vi.spyOn(learnerQuizApi, "submitAttempt").mockResolvedValue({} as LearnerAttemptResult);

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/learning/quizzes/quiz-1/attempt/att-1"]}>
          <Routes>
            <Route path="/learning/quizzes/:quizId/attempt/:attemptId" element={<QuizAttemptPage />} />
            <Route path="/learning/attempts/:attemptId/results" element={<div>Results Page</div>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText("Which candle has no real body?")).toBeInTheDocument();
    });

    await user.click(screen.getByLabelText(/Doji/i));
    await waitFor(() => {
      expect(saveSpy).toHaveBeenCalledWith("att-1", [
        { questionId: "q-1", selectedOptionId: "o-1" },
      ]);
    });

    await user.click(screen.getByRole("button", { name: /Submit Quiz/i }));
    await user.click(screen.getByRole("button", { name: /Confirm Submit/i }));

    await waitFor(() => {
      expect(submitSpy).toHaveBeenCalledWith("att-1");
    });
  });

  it("QuizResultsPage displays score, pass badge, XP, and question explanation", async () => {
    const result: LearnerAttemptResult = {
      attemptId: "att-1",
      attemptNumber: 1,
      quizId: "quiz-1",
      quizTitle: "Candlestick Quiz",
      passingScore: 70,
      isCurrentQuiz: true,
      lesson: {
        id: "lesson-1",
        title: "Candle Basics",
        slug: "candle-basics",
        module: { id: "mod-1", title: "TA 101", slug: "ta-101" },
      },
      status: "SUBMITTED",
      score: 100,
      earnedPoints: 5,
      totalPoints: 5,
      passed: true,
      autoSubmitted: false,
      startedAt: "2026-12-01T10:00:00Z",
      submittedAt: "2026-12-01T10:01:00Z",
      durationTakenSeconds: 60,
      xpAwardedForAttempt: 100,
      xpEarnedForLesson: true,
      questions: [
        {
          id: "q-1",
          questionText: "Which candle has no real body?",
          points: 5,
          pointsEarned: 5,
          orderIndex: 10,
          scenarioId: null,
          explanation: "A Doji opens and closes at virtually the same price.",
          selectedOptionId: "o-1",
          correctOptionId: "o-1",
          isCorrect: true,
          options: [
            { id: "o-1", optionText: "Doji", orderIndex: 0, isCorrect: true },
            { id: "o-2", optionText: "Marubozu", orderIndex: 1, isCorrect: false },
            { id: "o-3", optionText: "Hammer", orderIndex: 2, isCorrect: false },
            { id: "o-4", optionText: "Engulfing", orderIndex: 3, isCorrect: false },
          ],
        },
      ],
    };

    vi.spyOn(learnerQuizApi, "getAttemptResults").mockResolvedValue(result);

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/learning/attempts/att-1/results"]}>
          <Routes>
            <Route path="/learning/attempts/:attemptId/results" element={<QuizResultsPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText("100%")).toBeInTheDocument();
    });
    expect(screen.getByText("PASSED")).toBeInTheDocument();
    expect(screen.getByText(/\+100 XP awarded!/i)).toBeInTheDocument();
    expect(screen.getByText(/A Doji opens and closes/i)).toBeInTheDocument();
  });

  it("retains failed Q1 save across Q2 selection, blocks silent submit loss, and clears on retry", async () => {
    const user = userEvent.setup();
    const now = new Date();
    const twoQuestionAttempt: LearnerAttemptState = {
      id: "att-2",
      quizId: "quiz-1",
      quizTitle: "Recovery Quiz",
      lessonId: "lesson-1",
      passingScore: 50,
      timeLimitSeconds: 600,
      xpReward: 50,
      status: "IN_PROGRESS",
      startedAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + 600_000).toISOString(),
      submittedAt: null,
      abandonedAt: null,
      autoSubmitted: false,
      serverNow: now.toISOString(),
      questions: [
        {
          id: "q-1",
          questionText: "Question One",
          type: "SINGLE_CHOICE",
          orderIndex: 10,
          points: 5,
          scenarioId: null,
          options: [
            { id: "q1-o1", optionText: "Q1 Opt 1", orderIndex: 0 },
            { id: "q1-o2", optionText: "Q1 Opt 2", orderIndex: 1 },
            { id: "q1-o3", optionText: "Q1 Opt 3", orderIndex: 2 },
            { id: "q1-o4", optionText: "Q1 Opt 4", orderIndex: 3 },
          ],
        },
        {
          id: "q-2",
          questionText: "Question Two",
          type: "SINGLE_CHOICE",
          orderIndex: 20,
          points: 5,
          scenarioId: null,
          options: [
            { id: "q2-o1", optionText: "Q2 Opt 1", orderIndex: 0 },
            { id: "q2-o2", optionText: "Q2 Opt 2", orderIndex: 1 },
            { id: "q2-o3", optionText: "Q2 Opt 3", orderIndex: 2 },
            { id: "q2-o4", optionText: "Q2 Opt 4", orderIndex: 3 },
          ],
        },
      ],
      answers: [],
    };

    vi.spyOn(learnerQuizApi, "getAttempt").mockResolvedValue(twoQuestionAttempt);
    // Reject first 3 save attempts (Q1 fail, Q2 fail with Q1+Q2, Submit flush fail), then succeed on Retry
    const saveSpy = vi
      .spyOn(learnerQuizApi, "saveAnswers")
      .mockRejectedValueOnce(new Error("Network offline"))
      .mockRejectedValueOnce(new Error("Network offline"))
      .mockRejectedValueOnce(new Error("Network offline"))
      .mockResolvedValueOnce(twoQuestionAttempt);
    const submitSpy = vi
      .spyOn(learnerQuizApi, "submitAttempt")
      .mockResolvedValue({} as LearnerAttemptResult);

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/learning/quizzes/quiz-1/attempt/att-2"]}>
          <Routes>
            <Route path="/learning/quizzes/:quizId/attempt/:attemptId" element={<QuizAttemptPage />} />
            <Route path="/learning/attempts/:attemptId/results" element={<div>Results Page</div>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText("Question One")).toBeInTheDocument();
    });

    // 1. Q1 save fails
    await user.click(screen.getByLabelText(/Q1 Opt 1/i));
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/Network offline/i);
    });

    // 2. Navigate to Q2 and answer -> Q1 MUST still be included in the save payload!
    await user.click(screen.getByRole("button", { name: /Next Question/i }));
    await user.click(screen.getByLabelText(/Q2 Opt 2/i));
    await waitFor(() => {
      expect(saveSpy).toHaveBeenCalledTimes(2);
    });
    expect(saveSpy.mock.calls[1]![1]).toEqual(
      expect.arrayContaining([
        { questionId: "q-1", selectedOptionId: "q1-o1" },
        { questionId: "q-2", selectedOptionId: "q2-o2" },
      ]),
    );

    // 3. Submit while dirty/failing -> MUST NOT call submitAttempt
    await user.click(screen.getByRole("button", { name: /Submit Quiz/i }));
    await user.click(screen.getByRole("button", { name: /Confirm Submit/i }));
    await waitFor(() => {
      expect(saveSpy).toHaveBeenCalledTimes(3);
    });
    expect(submitSpy).not.toHaveBeenCalled();

    // 4. Retry succeeds and clears error banner
    await user.click(screen.getByRole("button", { name: /Retry Save/i }));
    await waitFor(() => {
      expect(screen.getByText(/All changes saved/i)).toBeInTheDocument();
    });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("persists latest selection on rapid changes and coordinates timer expiry without duplicate submit", async () => {
    const user = userEvent.setup();
    const now = new Date();
    const expiringAttempt: LearnerAttemptState = {
      id: "att-3",
      quizId: "quiz-1",
      quizTitle: "Rapid & Expiry Quiz",
      lessonId: "lesson-1",
      passingScore: 50,
      timeLimitSeconds: 2,
      xpReward: 50,
      status: "IN_PROGRESS",
      startedAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + 1200).toISOString(),
      submittedAt: null,
      abandonedAt: null,
      autoSubmitted: false,
      serverNow: now.toISOString(),
      questions: [
        {
          id: "q-1",
          questionText: "Rapid Q",
          type: "SINGLE_CHOICE",
          orderIndex: 10,
          points: 5,
          scenarioId: null,
          options: [
            { id: "o-1", optionText: "Opt A", orderIndex: 0 },
            { id: "o-2", optionText: "Opt B", orderIndex: 1 },
            { id: "o-3", optionText: "Opt C", orderIndex: 2 },
            { id: "o-4", optionText: "Opt D", orderIndex: 3 },
          ],
        },
      ],
      answers: [],
    };

    vi.spyOn(learnerQuizApi, "getAttempt").mockResolvedValue(expiringAttempt);
    const saveSpy = vi.spyOn(learnerQuizApi, "saveAnswers").mockResolvedValue(expiringAttempt);
    const submitSpy = vi
      .spyOn(learnerQuizApi, "submitAttempt")
      .mockResolvedValue({} as LearnerAttemptResult);

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/learning/quizzes/quiz-1/attempt/att-3"]}>
          <Routes>
            <Route path="/learning/quizzes/:quizId/attempt/:attemptId" element={<QuizAttemptPage />} />
            <Route path="/learning/attempts/:attemptId/results" element={<div>Results Page</div>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText("Rapid Q")).toBeInTheDocument();
    });

    // Rapidly click Opt A then Opt C
    await user.click(screen.getByLabelText(/Opt A/i));
    await user.click(screen.getByLabelText(/Opt C/i));

    // Wait for timer expiry auto-submit
    await waitFor(
      () => {
        expect(submitSpy).toHaveBeenCalledTimes(1);
      },
      { timeout: 4000 },
    );

    // Latest selection (o-3) was persisted
    const lastCallPayload = saveSpy.mock.calls[saveSpy.mock.calls.length - 1]![1];
    expect(lastCallPayload).toEqual([{ questionId: "q-1", selectedOptionId: "o-3" }]);
  });
});
