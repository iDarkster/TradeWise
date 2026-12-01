import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, CheckCircle, Copy, Edit, Plus, Trash2 } from "lucide-react";
import { Badge } from "../../../components/ui/Badge.js";
import { Button } from "../../../components/ui/Button.js";
import { Card } from "../../../components/ui/Card.js";
import { Input } from "../../../components/ui/Input.js";
import { Modal } from "../../../components/ui/Modal.js";
import { adminLearningApi } from "../api/adminLearningApi.js";
import { adminQuizApi, type AdminQuizListParams } from "../api/adminQuizApi.js";
import type { CreateQuizInput, QuizStatus } from "../../../types/assessment.js";
import styles from "./AdminQuizzesPage.module.css";

export function AdminQuizzesPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialLessonId = searchParams.get("lessonId") || "";

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"" | QuizStatus>("");
  const [lessonFilter, setLessonFilter] = useState(initialLessonId);

  // Create Quiz Modal State
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [selectedModuleId, setSelectedModuleId] = useState("");
  const [createLessonId, setCreateLessonId] = useState(initialLessonId);
  const [createTitle, setCreateTitle] = useState("");
  const [createDesc, setCreateDesc] = useState("");
  const [createTimeMinutes, setCreateTimeMinutes] = useState(10);
  const [createPassingScore, setCreatePassingScore] = useState(70);
  const [createXpReward, setCreateXpReward] = useState(50);
  const [createError, setCreateError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const queryParams: AdminQuizListParams = {
    page,
    limit: 10,
    search: search.trim() || undefined,
    status: status || undefined,
    lessonId: lessonFilter || undefined,
    sortBy: "createdAt",
    order: "desc",
  };

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["admin", "quizzes", queryParams],
    queryFn: () => adminQuizApi.listQuizzes(queryParams),
  });

  // Load modules and lessons for the Create Quiz modal
  const { data: modulesData } = useQuery({
    queryKey: ["admin", "learning", "modules", { page: 1, limit: 100 }],
    queryFn: () => adminLearningApi.listModules({ page: 1, limit: 100 }),
    enabled: isCreateOpen,
  });

  const { data: moduleDetailData } = useQuery({
    queryKey: ["admin", "learning", "module", selectedModuleId],
    queryFn: () => adminLearningApi.getModule(selectedModuleId),
    enabled: isCreateOpen && Boolean(selectedModuleId),
  });

  const createMutation = useMutation({
    mutationFn: (input: CreateQuizInput) => adminQuizApi.createQuiz(input),
    onSuccess: (quiz) => {
      queryClient.invalidateQueries({ queryKey: ["admin", "quizzes"] });
      setIsCreateOpen(false);
      navigate(`/admin/quizzes/${quiz.id}`);
    },
    onError: (err: Error) => {
      setCreateError(err.message || "Failed to create quiz.");
    },
  });

  const replaceMutation = useMutation({
    mutationFn: (id: string) => adminQuizApi.replaceQuiz(id),
    onSuccess: (newQuiz) => {
      queryClient.invalidateQueries({ queryKey: ["admin", "quizzes"] });
      navigate(`/admin/quizzes/${newQuiz.id}`);
    },
    onError: (err: Error) => setActionError(err.message),
  });

  const archiveMutation = useMutation({
    mutationFn: (id: string) => adminQuizApi.archiveQuiz(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin", "quizzes"] }),
    onError: (err: Error) => setActionError(err.message),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => adminQuizApi.deleteQuiz(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin", "quizzes"] }),
    onError: (err: Error) => setActionError(err.message),
  });

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    if (!createLessonId) {
      setCreateError("Please select a target lesson.");
      return;
    }
    if (!createTitle.trim()) {
      setCreateError("Quiz title is required.");
      return;
    }

    createMutation.mutate({
      lessonId: createLessonId,
      title: createTitle.trim(),
      description: createDesc.trim() || null,
      timeLimitSeconds: Math.max(10, Math.round(Number(createTimeMinutes) * 60)),
      passingScore: Number(createPassingScore),
      xpReward: Number(createXpReward),
    });
  };

  const quizzes = data?.quizzes ?? [];
  const pagination = data?.pagination ?? { page: 1, limit: 10, total: 0, totalPages: 1 };

  return (
    <Card
      title={
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%" }}>
          <h3 style={{ fontSize: "var(--font-size-xl)", margin: 0, fontWeight: 600 }}>
            Assessments &amp; Quizzes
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
            New Quiz
          </Button>
        </div>
      }
      subtitle="Create, configure, publish, and manage lesson assessments"
    >
      {actionError && <div className={styles.errorBanner}>{actionError}</div>}

      <div className={styles.filtersBar}>
        <div className={styles.searchWrapper}>
          <Input
            placeholder="Search quizzes by title or description..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
        </div>

        <select
          className={styles.select}
          value={status}
          onChange={(e) => {
            setStatus(e.target.value as "" | QuizStatus);
            setPage(1);
          }}
          aria-label="Filter by quiz status"
        >
          <option value="">All Statuses</option>
          <option value="DRAFT">DRAFT</option>
          <option value="PUBLISHED">PUBLISHED</option>
          <option value="ARCHIVED">ARCHIVED</option>
        </select>

        {lessonFilter && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setLessonFilter("");
              setPage(1);
            }}
          >
            Clear Lesson Filter
          </Button>
        )}
      </div>

      <div className={styles.tableWrapper}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th className={styles.th}>Quiz</th>
              <th className={styles.th}>Lesson</th>
              <th className={styles.th}>Status</th>
              <th className={styles.th}>Config</th>
              <th className={styles.th}>Questions</th>
              <th className={styles.th}>Attempts</th>
              <th className={styles.th} style={{ textAlign: "right" }}>
                Actions
              </th>
            </tr>
          </thead>
          <tbody>
            {isLoading && (
              <tr>
                <td colSpan={7} className={styles.emptyState}>
                  Loading assessments...
                </td>
              </tr>
            )}

            {isError && (
              <tr>
                <td colSpan={7} className={styles.emptyState} style={{ color: "var(--p-red-500)" }}>
                  {(error as Error)?.message || "Failed to load quizzes."}
                </td>
              </tr>
            )}

            {!isLoading && !isError && quizzes.length === 0 && (
              <tr>
                <td colSpan={7} className={styles.emptyState}>
                  No quizzes found matching the criteria.
                </td>
              </tr>
            )}

            {!isLoading &&
              !isError &&
              quizzes.map((q) => (
                <tr key={q.id} className={styles.tr}>
                  <td className={styles.td}>
                    <div className={styles.quizTitleCell}>
                      <Link to={`/admin/quizzes/${q.id}`} className={styles.quizTitle}>
                        {q.title}
                      </Link>
                      <span className={styles.quizMeta}>
                        {q.xpReward} XP • Pass {q.passingScore}%
                      </span>
                    </div>
                  </td>
                  <td className={styles.td}>
                    <div className={styles.quizTitleCell}>
                      <Link to={`/admin/learning/lessons/${q.lesson.id}`} className={styles.quizTitle}>
                        {q.lesson.title}
                      </Link>
                      <span className={styles.quizMeta}>{q.lesson.module.title}</span>
                    </div>
                  </td>
                  <td className={styles.td}>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                      <Badge
                        variant={
                          q.status === "PUBLISHED"
                            ? "success"
                            : q.status === "ARCHIVED"
                            ? "danger"
                            : "neutral"
                        }
                      >
                        {q.status}
                      </Badge>
                      {q.isCurrent && (
                        <Badge variant="info">
                          <CheckCircle size={12} style={{ marginRight: 3 }} />
                          Current
                        </Badge>
                      )}
                      {q.replacedByQuizId && !q.isCurrent && (
                        <Badge variant="warning">Replaced</Badge>
                      )}
                    </div>
                  </td>
                  <td className={styles.td}>
                    {Math.round(q.timeLimitSeconds / 60)} min
                  </td>
                  <td className={styles.td}>{q.questionCount}</td>
                  <td className={styles.td}>{q.attemptCount}</td>
                  <td className={styles.td} style={{ textAlign: "right" }}>
                    <div className={styles.actionsCell} style={{ justifyContent: "flex-end" }}>
                      <Link to={`/admin/quizzes/${q.id}`}>
                        <Button variant="outline" size="sm">
                          <Edit size={14} style={{ marginRight: 4 }} />
                          {q.status === "DRAFT" ? "Edit" : "View"}
                        </Button>
                      </Link>

                      {q.status === "PUBLISHED" && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => replaceMutation.mutate(q.id)}
                          isLoading={replaceMutation.isPending}
                          title="Create editable replacement draft"
                        >
                          <Copy size={14} style={{ marginRight: 4 }} />
                          Replace
                        </Button>
                      )}

                      {q.status !== "ARCHIVED" && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => archiveMutation.mutate(q.id)}
                          title="Archive quiz"
                        >
                          <Archive size={14} />
                        </Button>
                      )}

                      {q.status === "DRAFT" && q.attemptCount === 0 && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            if (window.confirm(`Delete draft quiz "${q.title}"?`)) {
                              deleteMutation.mutate(q.id);
                            }
                          }}
                          title="Delete draft quiz"
                        >
                          <Trash2 size={14} style={{ color: "var(--p-red-500)" }} />
                        </Button>
                      )}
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
            Page {pagination.page} of {pagination.totalPages} ({pagination.total} quizzes)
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

      {/* Create Quiz Modal */}
      <Modal
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        title="Create New Assessment Quiz"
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
              Create Quiz
            </Button>
          </div>
        }
      >
        <form onSubmit={handleCreateSubmit} className={styles.formModal}>
          {createError && <div className={styles.errorBanner}>{createError}</div>}

          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <label htmlFor="quiz-module-select" style={{ fontSize: "var(--font-size-xs)", fontWeight: 600 }}>
              1. Select Module
            </label>
            <select
              id="quiz-module-select"
              className={styles.select}
              value={selectedModuleId}
              onChange={(e) => {
                setSelectedModuleId(e.target.value);
                setCreateLessonId("");
              }}
            >
              <option value="">-- Choose a module --</option>
              {(modulesData?.modules ?? []).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title} ({m.status})
                </option>
              ))}
            </select>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <label htmlFor="quiz-lesson-select" style={{ fontSize: "var(--font-size-xs)", fontWeight: 600 }}>
              2. Select Lesson *
            </label>
            <select
              id="quiz-lesson-select"
              className={styles.select}
              value={createLessonId}
              onChange={(e) => setCreateLessonId(e.target.value)}
              required
            >
              <option value="">-- Choose a lesson --</option>
              {(moduleDetailData?.lessons ?? []).map((l) => (
                <option key={l.id} value={l.id}>
                  {l.title} ({l.status})
                </option>
              ))}
            </select>
          </div>

          <Input
            id="create-quiz-title"
            label="Quiz Title"
            value={createTitle}
            onChange={(e) => setCreateTitle(e.target.value)}
            placeholder="e.g. Candlestick Patterns Assessment"
            required
          />

          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <label htmlFor="create-quiz-desc" style={{ fontSize: "var(--font-size-xs)", fontWeight: 600 }}>
              Description (Optional)
            </label>
            <textarea
              id="create-quiz-desc"
              rows={2}
              style={{
                width: "100%",
                padding: "var(--space-3)",
                borderRadius: "var(--radius-md)",
                border: "1px solid var(--border-subtle)",
                fontFamily: "inherit",
                fontSize: "var(--font-size-sm)",
              }}
              value={createDesc}
              onChange={(e) => setCreateDesc(e.target.value)}
              placeholder="Brief instructions or scope for the learner..."
            />
          </div>

          <div className={styles.row2}>
            <Input
              id="create-quiz-time"
              label="Time Limit (minutes)"
              type="number"
              min="1"
              max="240"
              value={createTimeMinutes}
              onChange={(e) => setCreateTimeMinutes(Number(e.target.value))}
              required
            />
            <Input
              id="create-quiz-pass"
              label="Passing Score (%)"
              type="number"
              min="0"
              max="100"
              value={createPassingScore}
              onChange={(e) => setCreatePassingScore(Number(e.target.value))}
              required
            />
            <Input
              id="create-quiz-xp"
              label="XP Reward"
              type="number"
              min="0"
              max="10000"
              value={createXpReward}
              onChange={(e) => setCreateXpReward(Number(e.target.value))}
              required
            />
          </div>
        </form>
      </Modal>
    </Card>
  );
}
