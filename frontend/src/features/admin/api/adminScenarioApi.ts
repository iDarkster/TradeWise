import { apiClient } from "../../../lib/api/client.js";
import type {
  AdminScenarioDetail,
  AdminScenarioListResponse,
  CreateScenarioInput,
  ScenarioCandleInput,
  ScenarioDifficulty,
  UpdateScenarioInput,
} from "../../../types/learning.js";

export interface AdminScenarioListParams {
  page?: number;
  limit?: number;
  search?: string;
  difficulty?: ScenarioDifficulty;
  timeframe?: string;
}

export const adminScenarioApi = {
  async listScenarios(
    params?: AdminScenarioListParams,
  ): Promise<AdminScenarioListResponse> {
    return apiClient.get<AdminScenarioListResponse>("/api/admin/scenarios", {
      params: params as Record<string, string | number | boolean | undefined>,
    });
  },

  async getScenario(id: string): Promise<AdminScenarioDetail> {
    const res = await apiClient.get<{ scenario: AdminScenarioDetail }>(
      `/api/admin/scenarios/${encodeURIComponent(id)}`,
    );
    return res.scenario;
  },

  async createScenario(input: CreateScenarioInput): Promise<AdminScenarioDetail> {
    const res = await apiClient.post<{ scenario: AdminScenarioDetail }>(
      "/api/admin/scenarios",
      input,
    );
    return res.scenario;
  },

  async updateScenario(
    id: string,
    input: UpdateScenarioInput,
  ): Promise<AdminScenarioDetail> {
    const res = await apiClient.patch<{ scenario: AdminScenarioDetail }>(
      `/api/admin/scenarios/${encodeURIComponent(id)}`,
      input,
    );
    return res.scenario;
  },

  async deleteScenario(id: string): Promise<void> {
    await apiClient.delete(`/api/admin/scenarios/${encodeURIComponent(id)}`);
  },

  async addCandle(
    scenarioId: string,
    candle: ScenarioCandleInput,
  ): Promise<AdminScenarioDetail> {
    const res = await apiClient.post<{ scenario: AdminScenarioDetail }>(
      `/api/admin/scenarios/${encodeURIComponent(scenarioId)}/candles`,
      { candle },
    );
    return res.scenario;
  },

  async replaceCandles(
    scenarioId: string,
    candles: ScenarioCandleInput[],
  ): Promise<AdminScenarioDetail> {
    const res = await apiClient.put<{ scenario: AdminScenarioDetail }>(
      `/api/admin/scenarios/${encodeURIComponent(scenarioId)}/candles`,
      { candles },
    );
    return res.scenario;
  },

  async deleteCandle(
    scenarioId: string,
    candleId: string,
  ): Promise<AdminScenarioDetail> {
    const res = await apiClient.delete<{ scenario: AdminScenarioDetail }>(
      `/api/admin/scenarios/${encodeURIComponent(scenarioId)}/candles/${encodeURIComponent(candleId)}`,
    );
    return res.scenario;
  },
};
