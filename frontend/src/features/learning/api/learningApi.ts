import { apiClient } from "../../../lib/api/client.js";
import type {
  LearnerCatalogueQuery,
  LearnerCatalogueResult,
  LearnerLessonDetail,
  LearnerModuleDetail,
  LearnerProgressOverview,
  LearnerScenarioDeliveryDto,
  LessonProgressDto,
  ResumeLearningDto,
} from "../../../types/learning.js";

export const learningApi = {
  /**
   * Get public or personalized module catalogue.
   */
  async getCatalogue(params?: LearnerCatalogueQuery): Promise<LearnerCatalogueResult> {
    return apiClient.get<LearnerCatalogueResult>("/api/learning/modules", {
      params: params as Record<string, string | number | boolean | undefined>,
    });
  },

  /**
   * Get module details and published lessons by UUID or slug.
   */
  async getModuleDetail(idOrSlug: string): Promise<LearnerModuleDetail> {
    const result = await apiClient.get<{ module: LearnerModuleDetail }>(
      `/api/learning/modules/${encodeURIComponent(idOrSlug)}`,
    );
    return result.module;
  },

  /**
   * Get lesson details and published content blocks (requires auth).
   */
  async getLessonDetail(id: string): Promise<LearnerLessonDetail> {
    const result = await apiClient.get<{ lesson: LearnerLessonDetail }>(
      `/api/learning/lessons/${encodeURIComponent(id)}`,
    );
    return result.lesson;
  },

  /**
   * Get overall learning progress overview across published modules (requires auth).
   */
  async getProgressOverview(): Promise<LearnerProgressOverview> {
    const result = await apiClient.get<{ overview: LearnerProgressOverview }>(
      "/api/learning/progress",
    );
    return result.overview;
  },

  /**
   * Get the next incomplete published lesson to resume (requires auth).
   */
  async getResumeLesson(): Promise<ResumeLearningDto | null> {
    const result = await apiClient.get<{ resume: ResumeLearningDto | null }>(
      "/api/learning/resume",
    );
    return result.resume;
  },

  /**
   * Get learner progress for a specific lesson (requires auth).
   */
  async getLessonProgress(id: string): Promise<LessonProgressDto | null> {
    const result = await apiClient.get<{ progress: LessonProgressDto | null }>(
      `/api/learning/lessons/${encodeURIComponent(id)}/progress`,
    );
    return result.progress;
  },

  /**
   * Mark a lesson as completed (requires auth + CSRF).
   */
  async completeLesson(id: string): Promise<LessonProgressDto> {
    const result = await apiClient.post<{ progress: LessonProgressDto }>(
      `/api/learning/lessons/${encodeURIComponent(id)}/complete`,
    );
    return result.progress;
  },

  /**
   * Get educational synthetic scenario data for a lesson (requires auth).
   */
  async getLessonScenarioData(
    lessonId: string,
    scenarioId: string,
  ): Promise<LearnerScenarioDeliveryDto> {
    const result = await apiClient.get<{ scenario: LearnerScenarioDeliveryDto }>(
      `/api/learning/lessons/${encodeURIComponent(lessonId)}/scenarios/${encodeURIComponent(scenarioId)}`,
    );
    return result.scenario;
  },
};
