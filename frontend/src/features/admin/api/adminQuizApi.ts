import { apiClient } from "../../../lib/api/client.js";
import type {
  AdminQuizDetail,
  AdminQuizListResponse,
  AdminQuizPreview,
  AdminQuizQuestion,
  CreateQuestionInput,
  CreateQuizInput,
  QuizStatus,
  UpdateQuestionInput,
  UpdateQuizInput,
} from "../../../types/assessment.js";

export interface AdminQuizListParams {
  page?: number;
  limit?: number;
  search?: string;
  status?: QuizStatus;
  lessonId?: string;
  moduleId?: string;
  sortBy?: "createdAt" | "updatedAt" | "title" | "passingScore";
  order?: "asc" | "desc";
}

export const adminQuizApi = {
  async listQuizzes(params?: AdminQuizListParams): Promise<AdminQuizListResponse> {
    return apiClient.get<AdminQuizListResponse>("/api/admin/quizzes", {
      params: params as Record<string, string | number | boolean | undefined>,
    });
  },

  async createQuiz(input: CreateQuizInput): Promise<AdminQuizDetail> {
    const res = await apiClient.post<{ quiz: AdminQuizDetail }>("/api/admin/quizzes", input);
    return res.quiz;
  },

  async getQuiz(id: string): Promise<AdminQuizDetail> {
    const res = await apiClient.get<{ quiz: AdminQuizDetail }>(
      `/api/admin/quizzes/${encodeURIComponent(id)}`,
    );
    return res.quiz;
  },

  async updateQuiz(id: string, input: UpdateQuizInput): Promise<AdminQuizDetail> {
    const res = await apiClient.patch<{ quiz: AdminQuizDetail }>(
      `/api/admin/quizzes/${encodeURIComponent(id)}`,
      input,
    );
    return res.quiz;
  },

  async publishQuiz(id: string): Promise<AdminQuizDetail> {
    const res = await apiClient.post<{ quiz: AdminQuizDetail }>(
      `/api/admin/quizzes/${encodeURIComponent(id)}/publish`,
    );
    return res.quiz;
  },

  async replaceQuiz(id: string): Promise<AdminQuizDetail> {
    const res = await apiClient.post<{ quiz: AdminQuizDetail }>(
      `/api/admin/quizzes/${encodeURIComponent(id)}/replace`,
    );
    return res.quiz;
  },

  async archiveQuiz(id: string): Promise<AdminQuizDetail> {
    const res = await apiClient.post<{ quiz: AdminQuizDetail }>(
      `/api/admin/quizzes/${encodeURIComponent(id)}/archive`,
    );
    return res.quiz;
  },

  async deleteQuiz(id: string): Promise<void> {
    await apiClient.delete(`/api/admin/quizzes/${encodeURIComponent(id)}`);
  },

  async previewQuiz(id: string): Promise<AdminQuizPreview> {
    const res = await apiClient.get<{ quiz: AdminQuizPreview }>(
      `/api/admin/quizzes/${encodeURIComponent(id)}/preview`,
    );
    return res.quiz;
  },

  async addQuestion(
    quizId: string,
    input: CreateQuestionInput,
  ): Promise<AdminQuizQuestion> {
    const res = await apiClient.post<{ question: AdminQuizQuestion }>(
      `/api/admin/quizzes/${encodeURIComponent(quizId)}/questions`,
      input,
    );
    return res.question;
  },

  async updateQuestion(
    quizId: string,
    questionId: string,
    input: UpdateQuestionInput,
  ): Promise<AdminQuizQuestion> {
    const res = await apiClient.patch<{ question: AdminQuizQuestion }>(
      `/api/admin/quizzes/${encodeURIComponent(quizId)}/questions/${encodeURIComponent(questionId)}`,
      input,
    );
    return res.question;
  },

  async reorderQuestions(
    quizId: string,
    questionIds: string[],
  ): Promise<AdminQuizDetail> {
    const res = await apiClient.put<{ quiz: AdminQuizDetail }>(
      `/api/admin/quizzes/${encodeURIComponent(quizId)}/questions/reorder`,
      { questionIds },
    );
    return res.quiz;
  },

  async deleteQuestion(quizId: string, questionId: string): Promise<void> {
    await apiClient.delete(
      `/api/admin/quizzes/${encodeURIComponent(quizId)}/questions/${encodeURIComponent(questionId)}`,
    );
  },
};
