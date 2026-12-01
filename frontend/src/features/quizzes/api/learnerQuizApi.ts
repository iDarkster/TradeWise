import { apiClient } from "../../../lib/api/client.js";
import type {
  LearnerAttemptResult,
  LearnerAttemptState,
  LearnerLessonQuizSummary,
  LearnerQuizHistory,
  LearnerXpSummary,
} from "../../../types/assessment.js";
import type { LearnerScenarioDeliveryDto } from "../../../types/learning.js";

export const learnerQuizApi = {
  async getLessonQuiz(lessonId: string): Promise<LearnerLessonQuizSummary> {
    return apiClient.get<LearnerLessonQuizSummary>(
      `/api/learning/lessons/${encodeURIComponent(lessonId)}/quiz`,
    );
  },

  async startOrResumeAttempt(quizId: string): Promise<LearnerAttemptState> {
    const res = await apiClient.post<{ attempt: LearnerAttemptState }>(
      `/api/learning/quizzes/${encodeURIComponent(quizId)}/attempts`,
    );
    return res.attempt;
  },

  async getAttempt(attemptId: string): Promise<LearnerAttemptState> {
    const res = await apiClient.get<{ attempt: LearnerAttemptState }>(
      `/api/learning/attempts/${encodeURIComponent(attemptId)}`,
    );
    return res.attempt;
  },

  async saveAnswers(
    attemptId: string,
    answers: Array<{ questionId: string; selectedOptionId: string }>,
  ): Promise<LearnerAttemptState> {
    const res = await apiClient.put<{ attempt: LearnerAttemptState }>(
      `/api/learning/attempts/${encodeURIComponent(attemptId)}/answers`,
      { answers },
    );
    return res.attempt;
  },

  async submitAttempt(attemptId: string): Promise<LearnerAttemptResult> {
    const res = await apiClient.post<{ result: LearnerAttemptResult }>(
      `/api/learning/attempts/${encodeURIComponent(attemptId)}/submit`,
    );
    return res.result;
  },

  async abandonAttempt(attemptId: string): Promise<LearnerAttemptState> {
    const res = await apiClient.post<{ attempt: LearnerAttemptState }>(
      `/api/learning/attempts/${encodeURIComponent(attemptId)}/abandon`,
    );
    return res.attempt;
  },

  async getAttemptResults(attemptId: string): Promise<LearnerAttemptResult> {
    const res = await apiClient.get<{ result: LearnerAttemptResult }>(
      `/api/learning/attempts/${encodeURIComponent(attemptId)}/results`,
    );
    return res.result;
  },

  async getQuizHistory(quizId: string): Promise<LearnerQuizHistory> {
    return apiClient.get<LearnerQuizHistory>(
      `/api/learning/quizzes/${encodeURIComponent(quizId)}/attempts`,
    );
  },

  async getXpSummary(): Promise<LearnerXpSummary> {
    return apiClient.get<LearnerXpSummary>("/api/learning/xp");
  },

  async getAttemptQuestionScenario(
    attemptId: string,
    questionId: string,
  ): Promise<LearnerScenarioDeliveryDto> {
    const res = await apiClient.get<{ scenario: LearnerScenarioDeliveryDto }>(
      `/api/learning/attempts/${encodeURIComponent(attemptId)}/questions/${encodeURIComponent(questionId)}/scenario`,
    );
    return res.scenario;
  },
};
