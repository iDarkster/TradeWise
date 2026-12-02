import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BarChart2, Edit, Plus, Trash2 } from "lucide-react";
import { Badge } from "../../../components/ui/Badge.js";
import { Button } from "../../../components/ui/Button.js";
import { Card } from "../../../components/ui/Card.js";
import { Input } from "../../../components/ui/Input.js";
import { Modal } from "../../../components/ui/Modal.js";
import {
  adminScenarioApi,
  type AdminScenarioListParams,
} from "../api/adminScenarioApi.js";
import type {
  CreateScenarioInput,
  ScenarioDifficulty,
} from "../../../types/learning.js";
import styles from "./AdminQuizzesPage.module.css";

export function AdminScenariosPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [difficulty, setDifficulty] = useState<"" | ScenarioDifficulty>("");

  // Create Modal State
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [scenarioType, setScenarioType] = useState("REVERSAL");
  const [createDifficulty, setCreateDifficulty] =
    useState<ScenarioDifficulty>("BEGINNER");
  const [timeframe, setTimeframe] = useState("15m");
  const [createError, setCreateError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const queryParams: AdminScenarioListParams = {
    page,
    limit: 10,
    search: search.trim() || undefined,
    difficulty: difficulty || undefined,
  };

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["admin", "scenarios", queryParams],
    queryFn: () => adminScenarioApi.listScenarios(queryParams),
  });

  const createMutation = useMutation({
    mutationFn: (input: CreateScenarioInput) =>
      adminScenarioApi.createScenario(input),
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ["admin", "scenarios"] });
      setIsCreateOpen(false);
      navigate(`/admin/scenarios/${created.id}`);
    },
    onError: (err: Error) => setCreateError(err.message),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => adminScenarioApi.deleteScenario(id),
    onSuccess: () => {
      setActionError(null);
      queryClient.invalidateQueries({ queryKey: ["admin", "scenarios"] });
    },
    onError: (err: Error) => setActionError(err.message),
  });

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    if (!name.trim() || !description.trim() || !scenarioType.trim() || !timeframe.trim()) {
      setCreateError("All scenario metadata fields are required.");
      return;
    }

    createMutation.mutate({
      name: name.trim(),
      description: description.trim(),
      scenarioType: scenarioType.trim(),
      difficulty: createDifficulty,
      timeframe: timeframe.trim(),
    });
  };

  const scenarios = data?.scenarios ?? [];
  const pagination = data?.pagination ?? {
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 1,
  };

  return (
    <Card
      title={
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            width: "100%",
          }}
        >
          <h3 style={{ fontSize: "var(--font-size-xl)", margin: 0, fontWeight: 600 }}>
            Scenario Library
          </h3>
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              setCreateError(null);
              setIsCreateOpen(true);
            }}
          >
            <Plus size={14} style={{ marginRight: 6 }} />
            New Scenario
          </Button>
        </div>
      }
      subtitle="Create and manage reusable market scenarios and synthetic OHLCV candles"
    >
      {actionError && <div className={styles.errorBanner}>{actionError}</div>}

      <div className={styles.filtersBar}>
        <div className={styles.searchWrapper}>
          <Input
            placeholder="Search scenarios by name, type, or description..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
        </div>

        <select
          className={styles.select}
          value={difficulty}
          onChange={(e) => {
            setDifficulty(e.target.value as "" | ScenarioDifficulty);
            setPage(1);
          }}
          aria-label="Filter by difficulty"
        >
          <option value="">All Difficulties</option>
          <option value="BEGINNER">BEGINNER</option>
          <option value="INTERMEDIATE">INTERMEDIATE</option>
          <option value="ADVANCED">ADVANCED</option>
        </select>
      </div>

      <div className={styles.tableWrapper}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th className={styles.th}>Scenario</th>
              <th className={styles.th}>Timeframe</th>
              <th className={styles.th}>Difficulty</th>
              <th className={styles.th}>Candles</th>
              <th className={styles.th}>References</th>
              <th className={styles.th} style={{ textAlign: "right" }}>
                Actions
              </th>
            </tr>
          </thead>
          <tbody>
            {isLoading && (
              <tr>
                <td colSpan={6} className={styles.emptyState}>
                  Loading scenarios...
                </td>
              </tr>
            )}

            {isError && (
              <tr>
                <td colSpan={6} className={styles.emptyState} style={{ color: "var(--p-red-500)" }}>
                  {(error as Error)?.message || "Failed to load scenarios."}
                </td>
              </tr>
            )}

            {!isLoading && !isError && scenarios.length === 0 && (
              <tr>
                <td colSpan={6} className={styles.emptyState}>
                  No scenarios found matching the criteria.
                </td>
              </tr>
            )}

            {!isLoading &&
              !isError &&
              scenarios.map((s) => (
                <tr key={s.id} className={styles.tr}>
                  <td className={styles.td}>
                    <div className={styles.quizTitleCell}>
                      <Link to={`/admin/scenarios/${s.id}`} className={styles.quizTitle}>
                        {s.name}
                      </Link>
                      <span className={styles.quizMeta}>
                        {s.scenarioType} • {s.description.slice(0, 60)}
                        {s.description.length > 60 ? "..." : ""}
                      </span>
                    </div>
                  </td>
                  <td className={styles.td}>
                    <Badge variant="neutral">{s.timeframe}</Badge>
                  </td>
                  <td className={styles.td}>
                    <Badge
                      variant={
                        s.difficulty === "BEGINNER"
                          ? "success"
                          : s.difficulty === "INTERMEDIATE"
                          ? "warning"
                          : "danger"
                      }
                    >
                      {s.difficulty}
                    </Badge>
                  </td>
                  <td className={styles.td}>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                      <BarChart2 size={14} />
                      {s.candleCount}
                    </span>
                  </td>
                  <td className={styles.td}>{s.referenceCount}</td>
                  <td className={styles.td} style={{ textAlign: "right" }}>
                    <div className={styles.actionsCell} style={{ justifyContent: "flex-end" }}>
                      <Link to={`/admin/scenarios/${s.id}`}>
                        <Button variant="outline" size="sm">
                          <Edit size={14} style={{ marginRight: 4 }} />
                          Manage
                        </Button>
                      </Link>

                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          if (window.confirm(`Delete scenario "${s.name}"?`)) {
                            deleteMutation.mutate(s.id);
                          }
                        }}
                        title="Delete scenario"
                      >
                        <Trash2 size={14} style={{ color: "var(--p-red-500)" }} />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>

      {pagination.totalPages > 1 && (
        <div className={styles.paginationRow}>
          <span>
            Page {pagination.page} of {pagination.totalPages} ({pagination.total} scenarios)
          </span>
          <div style={{ display: "flex", gap: "var(--space-2)" }}>
            <Button
              variant="outline"
              size="sm"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
            >
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={page >= pagination.totalPages}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      )}

      <Modal
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        title="Create Market Scenario"
        footer={
          <div style={{ display: "flex", justifyContent: "flex-end", gap: "var(--space-2)" }}>
            <Button variant="outline" size="sm" onClick={() => setIsCreateOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={handleCreateSubmit}
              isLoading={createMutation.isPending}
            >
              Create Scenario
            </Button>
          </div>
        }
      >
        <form onSubmit={handleCreateSubmit} className={styles.formModal}>
          {createError && <div className={styles.errorBanner}>{createError}</div>}

          <Input
            id="create-scenario-name"
            label="Scenario Name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Bullish Engulfing at Support"
            required
          />

          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <label htmlFor="create-scenario-desc" style={{ fontSize: "var(--font-size-xs)", fontWeight: 600 }}>
              Description *
            </label>
            <textarea
              id="create-scenario-desc"
              rows={3}
              style={{
                width: "100%",
                padding: "var(--space-3)",
                borderRadius: "var(--radius-md)",
                border: "1px solid var(--border-subtle)",
                fontFamily: "inherit",
                fontSize: "var(--font-size-sm)",
              }}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe the market setup and learning objective..."
              required
            />
          </div>

          <div className={styles.row2}>
            <Input
              id="create-scenario-type"
              label="Scenario Type"
              value={scenarioType}
              onChange={(e) => setScenarioType(e.target.value)}
              placeholder="REVERSAL, BREAKOUT..."
              required
            />
            <Input
              id="create-scenario-tf"
              label="Timeframe"
              value={timeframe}
              onChange={(e) => setTimeframe(e.target.value)}
              placeholder="15m, 1h, 1D..."
              required
            />
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <label htmlFor="create-scenario-diff" style={{ fontSize: "var(--font-size-xs)", fontWeight: 600 }}>
              Difficulty
            </label>
            <select
              id="create-scenario-diff"
              className={styles.select}
              value={createDifficulty}
              onChange={(e) => setCreateDifficulty(e.target.value as ScenarioDifficulty)}
            >
              <option value="BEGINNER">BEGINNER</option>
              <option value="INTERMEDIATE">INTERMEDIATE</option>
              <option value="ADVANCED">ADVANCED</option>
            </select>
          </div>
        </form>
      </Modal>
    </Card>
  );
}
