import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CheckCircle,
  Copy,
  Edit,
  Eye,
  Info,
  Plus,
  Save,
  Trash2,
} from "lucide-react";
import { Badge } from "../../../components/ui/Badge.js";
import { Button } from "../../../components/ui/Button.js";
import { Card } from "../../../components/ui/Card.js";
import { Input } from "../../../components/ui/Input.js";
import { Modal } from "../../../components/ui/Modal.js";
import { adminQuizApi } from "../api/adminQuizApi.js";
import { QuestionEditorModal } from "../components/QuestionEditorModal.js";
import type {
  AdminQuizDetail,
  AdminQuizPreview,
  AdminQuizQuestion,
  CreateQuestionInput,
  UpdateQuizInput,
} from "../../../types/assessment.js";
import styles from "./AdminQuizDetailPage.module.css";

function QuizConfigForm({
  quiz,
  isEditable,
  onSave,
  isSaving,
}: {
  quiz: AdminQuizDetail;
  isEditable: boolean;
  onSave: (input: UpdateQuizInput) => void;
  isSaving: boolean;
}) {
  const [title, setTitle] = useState(quiz.title);
  const [description, setDescription] = useState(quiz.description ?? "");
  const [timeMinutes, setTimeMinutes] = useState(
    Math.max(1, Math.round(quiz.timeLimitSeconds / 60)),
  );
  const [passingScore, setPassingScore] = useState(quiz.passingScore);
  const [xpReward, setXpReward] = useState(quiz.xpReward);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      title: title.trim(),
      description: description.trim() || null,
      timeLimitSeconds: Math.max(10, Math.round(Number(timeMinutes) * 60)),
      passingScore: Number(passingScore),
      xpReward: Number(xpReward),
    });
  };

  return (
    <form onSubmit={handleSubmit} className={styles.metaGrid}>
      <Input
        id="quiz-edit-title"
        label="Quiz Title"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        disabled={!isEditable}
        required
      />

      <Input
        id="quiz-edit-time"
        label="Time Limit (minutes)"
        type="number"
        min="1"
        max="240"
        value={timeMinutes}
        onChange={(e) => setTimeMinutes(Number(e.target.value))}
        disabled={!isEditable}
        required
      />

      <Input
        id="quiz-edit-pass"
        label="Passing Score (%)"
        type="number"
        min="0"
        max="100"
        value={passingScore}
        onChange={(e) => setPassingScore(Number(e.target.value))}
        disabled={!isEditable}
        required
      />

      <Input
        id="quiz-edit-xp"
        label="XP Reward"
        type="number"
        min="0"
        max="10000"
        value={xpReward}
        onChange={(e) => setXpReward(Number(e.target.value))}
        disabled={!isEditable}
        required
      />

      <div className={styles.fullWidth} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        <label htmlFor="quiz-edit-desc" style={{ fontSize: "var(--font-size-xs)", fontWeight: 600 }}>
          Description
        </label>
        <textarea
          id="quiz-edit-desc"
          rows={2}
          disabled={!isEditable}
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
        />
      </div>

      {isEditable && (
        <div className={styles.fullWidth}>
          <Button type="submit" variant="primary" size="sm" isLoading={isSaving}>
            <Save size={14} style={{ marginRight: 6 }} />
            Save Quiz Configuration
          </Button>
        </div>
      )}
    </form>
  );
}

export function AdminQuizDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [questionModal, setQuestionModal] = useState<{
    isOpen: boolean;
    question: AdminQuizQuestion | null;
  }>({ isOpen: false, question: null });
  const [previewData, setPreviewData] = useState<AdminQuizPreview | null>(null);

  const { data: quiz, isLoading, isError, error } = useQuery({
    queryKey: ["admin", "quiz", id],
    queryFn: () => adminQuizApi.getQuiz(id!),
    enabled: Boolean(id),
  });

  const showSuccess = (msg: string) => {
    setActionError(null);
    setActionSuccess(msg);
    setTimeout(() => setActionSuccess(null), 4000);
  };

  const updateMutation = useMutation({
    mutationFn: (input: UpdateQuizInput) => adminQuizApi.updateQuiz(id!, input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "quiz", id] });
      queryClient.invalidateQueries({ queryKey: ["admin", "quizzes"] });
      showSuccess("Quiz configuration updated.");
    },
    onError: (err: Error) => setActionError(err.message),
  });

  const publishMutation = useMutation({
    mutationFn: () => adminQuizApi.publishQuiz(id!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "quiz", id] });
      queryClient.invalidateQueries({ queryKey: ["admin", "quizzes"] });
      showSuccess("Quiz published and set as current assessment for this lesson.");
    },
    onError: (err: Error) => setActionError(err.message),
  });

  const replaceMutation = useMutation({
    mutationFn: () => adminQuizApi.replaceQuiz(id!),
    onSuccess: (newQuiz) => {
      queryClient.invalidateQueries({ queryKey: ["admin", "quizzes"] });
      navigate(`/admin/quizzes/${newQuiz.id}`);
    },
    onError: (err: Error) => setActionError(err.message),
  });

  const archiveMutation = useMutation({
    mutationFn: () => adminQuizApi.archiveQuiz(id!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "quiz", id] });
      queryClient.invalidateQueries({ queryKey: ["admin", "quizzes"] });
      showSuccess("Quiz archived.");
    },
    onError: (err: Error) => setActionError(err.message),
  });

  const deleteMutation = useMutation({
    mutationFn: () => adminQuizApi.deleteQuiz(id!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "quizzes"] });
      navigate("/admin/quizzes");
    },
    onError: (err: Error) => setActionError(err.message),
  });

  const reorderMutation = useMutation({
    mutationFn: (questionIds: string[]) => adminQuizApi.reorderQuestions(id!, questionIds),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "quiz", id] });
      showSuccess("Question order updated.");
    },
    onError: (err: Error) => setActionError(err.message),
  });

  const deleteQuestionMutation = useMutation({
    mutationFn: (questionId: string) => adminQuizApi.deleteQuestion(id!, questionId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "quiz", id] });
      showSuccess("Question removed.");
    },
    onError: (err: Error) => setActionError(err.message),
  });

  const handleSaveQuestion = async (input: CreateQuestionInput) => {
    if (questionModal.question) {
      await adminQuizApi.updateQuestion(id!, questionModal.question.id, input);
      showSuccess("Question updated.");
    } else {
      await adminQuizApi.addQuestion(id!, input);
      showSuccess("Question added.");
    }
    queryClient.invalidateQueries({ queryKey: ["admin", "quiz", id] });
    setQuestionModal({ isOpen: false, question: null });
  };

  const handleMoveQuestion = (index: number, direction: "up" | "down") => {
    if (!quiz) return;
    const targetIdx = direction === "up" ? index - 1 : index + 1;
    if (targetIdx < 0 || targetIdx >= quiz.questions.length) return;
    const ids = quiz.questions.map((q) => q.id);
    const temp = ids[index]!;
    ids[index] = ids[targetIdx]!;
    ids[targetIdx] = temp;
    reorderMutation.mutate(ids);
  };

  const handleOpenPreview = async () => {
    try {
      const data = await adminQuizApi.previewQuiz(id!);
      setPreviewData(data);
    } catch (err) {
      setActionError((err as Error).message);
    }
  };

  if (isLoading) {
    return <Card title="Loading quiz..."><p>Loading assessment details...</p></Card>;
  }

  if (isError || !quiz) {
    return (
      <Card title="Quiz Not Found">
        <p style={{ color: "var(--p-red-500)" }}>
          {(error as Error)?.message || "Could not load quiz details."}
        </p>
        <Link to="/admin/quizzes">
          <Button variant="outline" size="sm">Back to Assessments</Button>
        </Link>
      </Card>
    );
  }

  const isDraft = quiz.status === "DRAFT";
  const canPublish =
    isDraft &&
    quiz.questions.length > 0 &&
    quiz.lesson.status === "PUBLISHED" &&
    quiz.lesson.module.status === "PUBLISHED";

  return (
    <div className={styles.container}>
      <nav aria-label="Breadcrumb">
        <Link to="/admin/quizzes" className={styles.backLink}>
          <ArrowLeft size={16} />
          <span>Back to Assessments</span>
        </Link>
      </nav>

      {actionError && <div className={styles.errorBanner}>{actionError}</div>}
      {actionSuccess && <div className={styles.successBanner}>{actionSuccess}</div>}

      <Card
        title={`Quiz: ${quiz.title}`}
        subtitle={`Lesson: "${quiz.lesson.title}" (${quiz.lesson.status}) • Module: "${quiz.lesson.module.title}" (${quiz.lesson.module.status})`}
      >
        <div className={styles.actionsHeader}>
          <div className={styles.statusArea}>
            <Badge
              variant={
                quiz.status === "PUBLISHED"
                  ? "success"
                  : quiz.status === "ARCHIVED"
                  ? "danger"
                  : "neutral"
              }
            >
              {quiz.status}
            </Badge>
            {quiz.isCurrent && (
              <Badge variant="info">
                <CheckCircle size={12} style={{ marginRight: 4 }} />
                Current Learner Quiz
              </Badge>
            )}
            {quiz.replacedByQuizId && (
              <Link to={`/admin/quizzes/${quiz.replacedByQuizId}`}>
                <Badge variant="warning">Replaced &rarr; View Newer</Badge>
              </Link>
            )}
            <span style={{ fontSize: "var(--font-size-xs)", color: "var(--text-secondary)" }}>
              Attempts recorded: {quiz.attemptCount}
            </span>
          </div>

          <div className={styles.buttonGroup}>
            <Button variant="outline" size="sm" onClick={handleOpenPreview}>
              <Eye size={14} style={{ marginRight: 4 }} />
              Preview as Learner
            </Button>

            {isDraft && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => publishMutation.mutate()}
                isLoading={publishMutation.isPending}
                disabled={!canPublish}
                title={
                  !canPublish
                    ? "Requires at least 1 question and PUBLISHED parent lesson/module"
                    : "Publish quiz and make it current for learners"
                }
              >
                Publish Quiz
              </Button>
            )}

            {quiz.status === "PUBLISHED" && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => replaceMutation.mutate()}
                isLoading={replaceMutation.isPending}
              >
                <Copy size={14} style={{ marginRight: 4 }} />
                Create Replacement Draft
              </Button>
            )}

            {quiz.status !== "ARCHIVED" && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => archiveMutation.mutate()}
                isLoading={archiveMutation.isPending}
              >
                <Archive size={14} style={{ marginRight: 4 }} />
                Archive
              </Button>
            )}

            {isDraft && quiz.attemptCount === 0 && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  if (window.confirm(`Permanently delete draft quiz "${quiz.title}"?`)) {
                    deleteMutation.mutate();
                  }
                }}
              >
                <Trash2 size={14} style={{ color: "var(--p-red-500)" }} />
              </Button>
            )}
          </div>
        </div>

        {!isDraft && (
          <div className={styles.infoBanner}>
            <Info size={16} style={{ display: "inline-block", verticalAlign: "middle", marginRight: 6 }} />
            <strong>Immutable Assessment:</strong> Published and archived quizzes cannot be edited directly so historical learner attempts remain accurate. Click <strong>Create Replacement Draft</strong> to clone and modify this quiz.
          </div>
        )}

        {isDraft && (quiz.lesson.status !== "PUBLISHED" || quiz.lesson.module.status !== "PUBLISHED") && (
          <div className={styles.infoBanner}>
            <Info size={16} style={{ display: "inline-block", verticalAlign: "middle", marginRight: 6 }} />
            <strong>Publishing Prerequisite:</strong> Both the parent lesson and module must be PUBLISHED before this quiz can be published.
          </div>
        )}

        <QuizConfigForm
          key={`${quiz.id}-${quiz.updatedAt}`}
          quiz={quiz}
          isEditable={isDraft}
          onSave={(input) => updateMutation.mutate(input)}
          isSaving={updateMutation.isPending}
        />
      </Card>

      {/* Questions Card */}
      <Card
        title={
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%" }}>
            <h3 style={{ fontSize: "var(--font-size-xl)", margin: 0, fontWeight: 600 }}>
              Questions ({quiz.questions.length})
            </h3>
            {isDraft && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => setQuestionModal({ isOpen: true, question: null })}
              >
                <Plus size={14} style={{ marginRight: 6 }} />
                Add Question
              </Button>
            )}
          </div>
        }
        subtitle="Single-choice questions with exactly 4 options and 1 correct answer"
      >
        {quiz.questions.length === 0 ? (
          <p style={{ color: "var(--text-secondary)", textAlign: "center", padding: "var(--space-6)" }}>
            No questions added yet. Add at least 1 question before publishing.
          </p>
        ) : (
          <div className={styles.questionsList}>
            {quiz.questions.map((q, idx) => (
              <div key={q.id} className={styles.questionCard}>
                <div className={styles.questionHeader}>
                  <div style={{ flex: 1 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                      <Badge variant="neutral">Q{idx + 1}</Badge>
                      <Badge variant="info">{q.points} pts</Badge>
                      {q.scenarioId && (
                        <Badge variant="warning">
                          Scenario: {q.scenario?.name || q.scenarioId.slice(0, 8)}
                        </Badge>
                      )}
                    </div>
                    <div style={{ fontWeight: 600, fontSize: "var(--font-size-base)" }}>
                      {q.questionText}
                    </div>
                  </div>

                  {isDraft && (
                    <div className={styles.questionActions}>
                      <button
                        type="button"
                        className={styles.iconBtn}
                        disabled={idx === 0}
                        onClick={() => handleMoveQuestion(idx, "up")}
                        aria-label="Move question up"
                      >
                        <ArrowUp size={14} />
                      </button>
                      <button
                        type="button"
                        className={styles.iconBtn}
                        disabled={idx === quiz.questions.length - 1}
                        onClick={() => handleMoveQuestion(idx, "down")}
                        aria-label="Move question down"
                      >
                        <ArrowDown size={14} />
                      </button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setQuestionModal({ isOpen: true, question: q })}
                      >
                        <Edit size={14} style={{ marginRight: 4 }} />
                        Edit
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          if (window.confirm("Delete this question?")) {
                            deleteQuestionMutation.mutate(q.id);
                          }
                        }}
                      >
                        <Trash2 size={14} style={{ color: "var(--p-red-500)" }} />
                      </Button>
                    </div>
                  )}
                </div>

                <div className={styles.optionsGrid}>
                  {q.options.map((opt, optIdx) => (
                    <div
                      key={opt.id}
                      className={[
                        styles.optionItem,
                        opt.isCorrect ? styles.optionCorrect : "",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {opt.isCorrect && (
                        <CheckCircle size={14} style={{ color: "var(--p-green-500)", flexShrink: 0 }} />
                      )}
                      <span>
                        <strong>{String.fromCharCode(65 + optIdx)}.</strong> {opt.optionText}
                      </span>
                    </div>
                  ))}
                </div>

                {q.explanation && (
                  <div style={{ fontSize: "var(--font-size-xs)", color: "var(--text-secondary)" }}>
                    <strong>Explanation:</strong> {q.explanation}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>

      {questionModal.isOpen && (
        <QuestionEditorModal
          isOpen={questionModal.isOpen}
          onClose={() => setQuestionModal({ isOpen: false, question: null })}
          initialQuestion={questionModal.question}
          onSave={handleSaveQuestion}
        />
      )}

      {/* Learner Preview Modal */}
      {previewData && (
        <Modal
          isOpen={Boolean(previewData)}
          onClose={() => setPreviewData(null)}
          title={`Learner Preview: ${previewData.title}`}
          footer={
            <Button variant="primary" size="sm" onClick={() => setPreviewData(null)}>
              Close Preview
            </Button>
          }
        >
          <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
            <div style={{ fontSize: "var(--font-size-sm)", color: "var(--text-secondary)" }}>
              Time Limit: {Math.round(previewData.timeLimitSeconds / 60)} min • Passing Score:{" "}
              {previewData.passingScore}% • XP Reward: {previewData.xpReward} XP
            </div>
            {previewData.questions.map((q, idx) => (
              <div
                key={q.id}
                style={{
                  padding: "var(--space-3)",
                  border: "1px solid var(--border-subtle)",
                  borderRadius: "var(--radius-md)",
                }}
              >
                <div style={{ fontWeight: 600, marginBottom: "var(--space-2)" }}>
                  {idx + 1}. {q.questionText} ({q.points} pts)
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  {q.options.map((opt) => (
                    <label key={opt.id} style={{ display: "flex", gap: 8, fontSize: "var(--font-size-sm)" }}>
                      <input type="radio" name={`preview-${q.id}`} disabled />
                      <span>{opt.optionText}</span>
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </Modal>
      )}
    </div>
  );
}
