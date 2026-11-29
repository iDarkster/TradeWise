import { apiClient } from "../../../lib/api/client.js";
import type {
  AdminContentBlock,
  AdminLessonDetail,
  AdminLessonListResult,
  AdminModuleDetail,
  AdminModuleListResult,
  ContentBlockInput,
  CreateLessonInput,
  CreateModuleInput,
  LessonListQuery,
  ModuleListQuery,
  PublishModuleInput,
  UpdateLessonInput,
  UpdateModuleInput,
} from "../../../types/learning.js";

export const adminLearningApi = {
  /* ------------------------------------------------------------------------ */
  /* Module Administration                                                    */
  /* ------------------------------------------------------------------------ */

  async listModules(params?: ModuleListQuery): Promise<AdminModuleListResult> {
    return apiClient.get<AdminModuleListResult>("/api/admin/modules", {
      params: params as Record<string, string | number | boolean | undefined>,
    });
  },

  async getModule(id: string): Promise<AdminModuleDetail> {
    const result = await apiClient.get<{ module: AdminModuleDetail }>(
      `/api/admin/modules/${encodeURIComponent(id)}`,
    );
    return result.module;
  },

  async createModule(input: CreateModuleInput): Promise<AdminModuleDetail> {
    const result = await apiClient.post<{ module: AdminModuleDetail }>(
      "/api/admin/modules",
      input,
    );
    return result.module;
  },

  async updateModule(id: string, input: UpdateModuleInput): Promise<AdminModuleDetail> {
    const result = await apiClient.patch<{ module: AdminModuleDetail }>(
      `/api/admin/modules/${encodeURIComponent(id)}`,
      input,
    );
    return result.module;
  },

  async publishModule(
    id: string,
    input: PublishModuleInput = {},
  ): Promise<AdminModuleDetail> {
    const result = await apiClient.post<{ module: AdminModuleDetail }>(
      `/api/admin/modules/${encodeURIComponent(id)}/publish`,
      input,
    );
    return result.module;
  },

  async unpublishModule(id: string): Promise<AdminModuleDetail> {
    const result = await apiClient.post<{ module: AdminModuleDetail }>(
      `/api/admin/modules/${encodeURIComponent(id)}/unpublish`,
    );
    return result.module;
  },

  async archiveModule(id: string): Promise<AdminModuleDetail> {
    const result = await apiClient.post<{ module: AdminModuleDetail }>(
      `/api/admin/modules/${encodeURIComponent(id)}/archive`,
    );
    return result.module;
  },

  async deleteModule(id: string): Promise<{ success: boolean }> {
    return apiClient.delete<{ success: boolean }>(
      `/api/admin/modules/${encodeURIComponent(id)}`,
    );
  },

  /* ------------------------------------------------------------------------ */
  /* Lesson Administration                                                    */
  /* ------------------------------------------------------------------------ */

  async listLessons(
    moduleId: string,
    params?: LessonListQuery,
  ): Promise<AdminLessonListResult> {
    return apiClient.get<AdminLessonListResult>(
      `/api/admin/modules/${encodeURIComponent(moduleId)}/lessons`,
      {
        params: params as Record<string, string | number | boolean | undefined>,
      },
    );
  },

  async getLesson(id: string): Promise<AdminLessonDetail> {
    const result = await apiClient.get<{ lesson: AdminLessonDetail }>(
      `/api/admin/lessons/${encodeURIComponent(id)}`,
    );
    return result.lesson;
  },

  async createLesson(
    moduleId: string,
    input: CreateLessonInput,
  ): Promise<AdminLessonDetail> {
    const result = await apiClient.post<{ lesson: AdminLessonDetail }>(
      `/api/admin/modules/${encodeURIComponent(moduleId)}/lessons`,
      input,
    );
    return result.lesson;
  },

  async updateLesson(
    id: string,
    input: UpdateLessonInput,
  ): Promise<AdminLessonDetail> {
    const result = await apiClient.patch<{ lesson: AdminLessonDetail }>(
      `/api/admin/lessons/${encodeURIComponent(id)}`,
      input,
    );
    return result.lesson;
  },

  async publishLesson(id: string): Promise<AdminLessonDetail> {
    const result = await apiClient.post<{ lesson: AdminLessonDetail }>(
      `/api/admin/lessons/${encodeURIComponent(id)}/publish`,
    );
    return result.lesson;
  },

  async unpublishLesson(id: string): Promise<AdminLessonDetail> {
    const result = await apiClient.post<{ lesson: AdminLessonDetail }>(
      `/api/admin/lessons/${encodeURIComponent(id)}/unpublish`,
    );
    return result.lesson;
  },

  async archiveLesson(id: string): Promise<AdminLessonDetail> {
    const result = await apiClient.post<{ lesson: AdminLessonDetail }>(
      `/api/admin/lessons/${encodeURIComponent(id)}/archive`,
    );
    return result.lesson;
  },

  async deleteLesson(id: string): Promise<{ success: boolean }> {
    return apiClient.delete<{ success: boolean }>(
      `/api/admin/lessons/${encodeURIComponent(id)}`,
    );
  },

  /* ------------------------------------------------------------------------ */
  /* Content Block Administration                                             */
  /* ------------------------------------------------------------------------ */

  async getLessonBlocks(lessonId: string): Promise<AdminContentBlock[]> {
    const result = await apiClient.get<{ blocks: AdminContentBlock[] }>(
      `/api/admin/lessons/${encodeURIComponent(lessonId)}/blocks`,
    );
    return result.blocks;
  },

  async addBlock(
    lessonId: string,
    block: ContentBlockInput,
  ): Promise<AdminContentBlock> {
    const result = await apiClient.post<{ block: AdminContentBlock }>(
      `/api/admin/lessons/${encodeURIComponent(lessonId)}/blocks`,
      { block },
    );
    return result.block;
  },

  async updateBlock(
    lessonId: string,
    blockId: string,
    block: ContentBlockInput,
  ): Promise<AdminContentBlock> {
    const result = await apiClient.put<{ block: AdminContentBlock }>(
      `/api/admin/lessons/${encodeURIComponent(lessonId)}/blocks/${encodeURIComponent(blockId)}`,
      { block },
    );
    return result.block;
  },

  async deleteBlock(
    lessonId: string,
    blockId: string,
  ): Promise<{ success: boolean }> {
    return apiClient.delete<{ success: boolean }>(
      `/api/admin/lessons/${encodeURIComponent(lessonId)}/blocks/${encodeURIComponent(blockId)}`,
    );
  },

  async batchReplaceBlocks(
    lessonId: string,
    blocks: ContentBlockInput[],
  ): Promise<AdminContentBlock[]> {
    const result = await apiClient.put<{ blocks: AdminContentBlock[] }>(
      `/api/admin/lessons/${encodeURIComponent(lessonId)}/blocks`,
      { blocks },
    );
    return result.blocks;
  },
};
