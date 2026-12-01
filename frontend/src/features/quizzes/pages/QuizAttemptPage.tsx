import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle, Clock, Flag } from "lucide-react";
import { Badge } from "../../../components/ui/Badge.js";
import { Button } from "../../../components/ui/Button.js";
import { Modal } from "../../../components/ui/Modal.js";
import { learnerQuizApi } from "../api/learnerQuizApi.js";
import { QuizScenarioViewer } from "../components/QuizScenarioViewer.js";
import styles from "./QuizAttemptPage.module.css";

function formatRemaining(seconds: number): string {
  const clamped = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function QuizAttemptPage() {
  const { quizId, attemptId } = useParams<{ quizId: string; attemptId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [currentIdx, setCurrentIdx] = useState(0);
  const [localSelections, setLocalSelections] = useState<Record<string, string>>({});
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const [isSubmitModalOpen, setIsSubmitModalOpen] = useState(false);
  const [isAbandonModalOpen, setIsAbandonModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isAbandoning, setIsAbandoning] = useState(false);

  // Track latest in-flight save promise, dirty question IDs, and latest selection map
  const saveChainRef = useRef<Promise<void>>(Promise.resolve());
  const latestAnswersRef = useRef<Record<string, string>>({});
  const dirtyQuestionIdsRef = useRef<Set<string>>(new Set());
  const isSubmittingRef = useRef(false);

  const { data: attempt, isLoading, isError, error } = useQuery({
    queryKey: ["learning", "attempt", attemptId],
    queryFn: () => learnerQuizApi.getAttempt(attemptId!),
    enabled: Boolean(attemptId),
    refetchOnWindowFocus: false,
  });

  const selectedAnswers = useMemo(() => {
    const merged: Record<string, string> = {};
    for (const ans of attempt?.answers ?? []) {
      merged[ans.questionId] = ans.selectedOptionId;
    }
    return { ...merged, ...localSelections };
  }, [attempt?.answers, localSelections]);

  // Keep latestAnswersRef synchronized with hydrated + local selections
  useEffect(() => {
    latestAnswersRef.current = { ...selectedAnswers, ...latestAnswersRef.current };
  }, [selectedAnswers]);

  // Redirect if already finalized
  useEffect(() => {
    if (!attempt) return;

    if (attempt.status === "SUBMITTED") {
      navigate(`/learning/attempts/${attempt.id}/results`, { replace: true });
      return;
    }

    if (attempt.status === "ABANDONED") {
      navigate(`/learning/lessons/${attempt.lessonId}`, { replace: true });
      return;
    }
  }, [attempt, navigate]);

  // Synchronized server countdown timer
  useEffect(() => {
    if (!attempt || attempt.status !== "IN_PROGRESS") return;

    const serverOffsetMs = new Date(attempt.serverNow).getTime() - Date.now();
    const expiresMs = new Date(attempt.expiresAt).getTime();

    const updateTick = () => {
      const serverNowApprox = Date.now() + serverOffsetMs;
      const diffSec = Math.ceil((expiresMs - serverNowApprox) / 1000);
      setRemainingSeconds(Math.max(0, diffSec));

      if (diffSec <= 0 && !isSubmittingRef.current) {
        isSubmittingRef.current = true;
        setIsSubmitting(true);

        // Coordinate with pending autosaves up to a bounded wait so expiry cannot hang
        Promise.race([
          saveChainRef.current.catch(() => undefined),
          new Promise<void>((resolve) => setTimeout(resolve, 1500)),
        ])
          .then(() => learnerQuizApi.submitAttempt(attempt.id))
          .then(() => {
            queryClient.invalidateQueries({ queryKey: ["learning", "lesson-quiz"] });
            queryClient.invalidateQueries({ queryKey: ["learning", "xp"] });
            navigate(`/learning/attempts/${attempt.id}/results`, { replace: true });
          })
          .catch(() => {
            isSubmittingRef.current = false;
            setIsSubmitting(false);
          });
      }
    };

    updateTick();
    const interval = setInterval(updateTick, 1000);
    return () => clearInterval(interval);
  }, [attempt, navigate, queryClient]);

  const flushPendingSaves = useCallback((): Promise<void> => {
    if (!attemptId || dirtyQuestionIdsRef.current.size === 0) {
      return Promise.resolve();
    }

    setSaveState("saving");
    setSaveError(null);

    saveChainRef.current = saveChainRef.current
      .catch(() => undefined)
      .then(async () => {
        const toSaveIds = Array.from(dirtyQuestionIdsRef.current);
        if (toSaveIds.length === 0) {
          return;
        }

        const payload = toSaveIds
          .map((qId) => ({
            questionId: qId,
            selectedOptionId: latestAnswersRef.current[qId],
          }))
          .filter(
            (item): item is { questionId: string; selectedOptionId: string } =>
              Boolean(item.selectedOptionId),
          );

        if (payload.length === 0) {
          return;
        }

        await learnerQuizApi.saveAnswers(attemptId, payload);

        // Only mark an answer clean if its latest value matches what just succeeded
        for (const item of payload) {
          if (latestAnswersRef.current[item.questionId] === item.selectedOptionId) {
            dirtyQuestionIdsRef.current.delete(item.questionId);
          }
        }

        if (dirtyQuestionIdsRef.current.size === 0) {
          setSaveState("saved");
          setSaveError(null);
        }
      })
      .catch((err: Error) => {
        setSaveState("error");
        setSaveError(
          err.message || "Failed to autosave answer. Please retry before submitting.",
        );
        if (err.message?.toLowerCase().includes("expired")) {
          navigate(`/learning/attempts/${attemptId}/results`, { replace: true });
        }
      });

    return saveChainRef.current;
  }, [attemptId, navigate]);

  const handleSelectOption = (questionId: string, optionId: string) => {
    const nextLocal = { ...localSelections, [questionId]: optionId };
    latestAnswersRef.current = { ...selectedAnswers, [questionId]: optionId };
    dirtyQuestionIdsRef.current.add(questionId);
    setLocalSelections(nextLocal);
    void flushPendingSaves();
  };

  const handleRetrySave = () => {
    if (dirtyQuestionIdsRef.current.size === 0) {
      for (const qId of Object.keys(latestAnswersRef.current)) {
        dirtyQuestionIdsRef.current.add(qId);
      }
    }
    void flushPendingSaves();
  };

  const handleSubmit = async () => {
    if (!attemptId || isSubmittingRef.current) return;
    isSubmittingRef.current = true;
    setIsSubmitting(true);
    try {
      // Wait for any in-flight autosave and flush any remaining dirty answers
      await saveChainRef.current;
      if (dirtyQuestionIdsRef.current.size > 0) {
        await flushPendingSaves();
      }

      if (dirtyQuestionIdsRef.current.size > 0) {
        isSubmittingRef.current = false;
        setIsSubmitting(false);
        setIsSubmitModalOpen(false);
        setSaveState("error");
        setSaveError(
          "Some answers could not be saved. Please retry saving before submitting.",
        );
        return;
      }

      await learnerQuizApi.submitAttempt(attemptId);
      queryClient.invalidateQueries({ queryKey: ["learning", "lesson-quiz"] });
      queryClient.invalidateQueries({ queryKey: ["learning", "xp"] });
      navigate(`/learning/attempts/${attemptId}/results`, { replace: true });
    } catch (err) {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
      setIsSubmitModalOpen(false);
      setSaveError((err as Error).message || "Failed to submit quiz.");
    }
  };

  const handleAbandon = async () => {
    if (!attemptId || isAbandoning || !attempt) return;
    setIsAbandoning(true);
    try {
      await learnerQuizApi.abandonAttempt(attemptId);
      queryClient.invalidateQueries({ queryKey: ["learning", "lesson-quiz"] });
      navigate(`/learning/lessons/${attempt.lessonId}`, { replace: true });
    } catch (err) {
      setIsAbandoning(false);
      setIsAbandonModalOpen(false);
      setSaveError((err as Error).message || "Failed to abandon quiz.");
    }
  };

  const questions = useMemo(() => attempt?.questions ?? [], [attempt?.questions]);
  const answeredCount = useMemo(
    () => questions.filter((q) => Boolean(selectedAnswers[q.id])).length,
    [questions, selectedAnswers],
  );

  if (isLoading) {
    return (
      <div className={styles.container}>
        <p>Loading assessment attempt...</p>
      </div>
    );
  }

  if (isError || !attempt) {
    return (
      <div className={styles.container}>
        <div className={styles.errorBanner}>
          <span>{(error as Error)?.message || "Unable to load quiz attempt."}</span>
          <Button variant="outline" size="sm" onClick={() => navigate("/learning")}>
            Back to Curriculum
          </Button>
        </div>
      </div>
    );
  }

  const currentQuestion = questions[currentIdx];
  const unansweredCount = questions.length - answeredCount;
  const isUrgent = remainingSeconds !== null && remainingSeconds <= 60;

  return (
    <div className={styles.container} data-quiz-id={quizId}>
      <header className={styles.topBar}>
        <div>
          <h1 className={styles.quizTitle}>{attempt.quizTitle}</h1>
          <div className={styles.saveStatus} aria-live="polite">
            {answeredCount} of {questions.length} answered •{" "}
            {saveState === "saving"
              ? "Saving..."
              : saveState === "saved"
              ? "All changes saved"
              : saveState === "error"
              ? "Save failed"
              : "Autosave active"}
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "var(--space-3)", flexWrap: "wrap" }}>
          {remainingSeconds !== null && (
            <div
              className={[styles.timerBox, isUrgent ? styles.timerUrgent : ""].filter(Boolean).join(" ")}
              aria-label="Time remaining"
            >
              <Clock size={16} />
              <span>{formatRemaining(remainingSeconds)}</span>
            </div>
          )}

          <Button
            variant="outline"
            size="sm"
            onClick={() => setIsAbandonModalOpen(true)}
            disabled={isSubmitting || isAbandoning}
          >
            <Flag size={14} style={{ marginRight: 6 }} />
            Abandon
          </Button>

          <Button
            variant="primary"
            size="sm"
            onClick={() => setIsSubmitModalOpen(true)}
            isLoading={isSubmitting}
          >
            <CheckCircle size={14} style={{ marginRight: 6 }} />
            Submit Quiz
          </Button>
        </div>
      </header>

      {saveError && (
        <div className={styles.errorBanner} role="alert">
          <span>{saveError}</span>
          <Button variant="outline" size="sm" onClick={handleRetrySave}>
            Retry Save
          </Button>
        </div>
      )}

      {/* Question Navigator Pills */}
      <nav className={styles.navPills} aria-label="Question navigation">
        {questions.map((q, idx) => {
          const isAnswered = Boolean(selectedAnswers[q.id]);
          const isActive = idx === currentIdx;
          return (
            <button
              key={q.id}
              type="button"
              onClick={() => setCurrentIdx(idx)}
              className={[
                styles.navPill,
                isAnswered ? styles.navPillAnswered : "",
                isActive ? styles.navPillActive : "",
              ]
                .filter(Boolean)
                .join(" ")}
              aria-current={isActive ? "step" : undefined}
              aria-label={`Question ${idx + 1}${isAnswered ? ", answered" : ", unanswered"}`}
            >
              {idx + 1}
            </button>
          );
        })}
      </nav>

      {/* Active Question Card */}
      {currentQuestion && (
        <section className={styles.questionCard} aria-label={`Question ${currentIdx + 1}`}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <Badge variant="neutral">
              Question {currentIdx + 1} of {questions.length}
            </Badge>
            <Badge variant="info">{currentQuestion.points} pts</Badge>
          </div>

          <h2 className={styles.questionStem}>{currentQuestion.questionText}</h2>

          {currentQuestion.scenarioId && (
            <QuizScenarioViewer
              attemptId={attempt.id}
              questionId={currentQuestion.id}
            />
          )}

          <div className={styles.optionsList} role="radiogroup" aria-label="Answer options">
            {currentQuestion.options.map((opt, optIdx) => {
              const isSelected = selectedAnswers[currentQuestion.id] === opt.id;
              return (
                <label
                  key={opt.id}
                  className={[
                    styles.optionLabel,
                    isSelected ? styles.optionSelected : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  <input
                    type="radio"
                    name={`question-${currentQuestion.id}`}
                    checked={isSelected}
                    onChange={() => handleSelectOption(currentQuestion.id, opt.id)}
                  />
                  <span>
                    <strong>{String.fromCharCode(65 + optIdx)}.</strong> {opt.optionText}
                  </span>
                </label>
              );
            })}
          </div>
        </section>
      )}

      <footer className={styles.footerNav}>
        <Button
          variant="outline"
          size="sm"
          disabled={currentIdx === 0}
          onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
        >
          Previous Question
        </Button>

        {currentIdx < questions.length - 1 ? (
          <Button
            variant="primary"
            size="sm"
            onClick={() => setCurrentIdx((i) => Math.min(questions.length - 1, i + 1))}
          >
            Next Question
          </Button>
        ) : (
          <Button
            variant="primary"
            size="sm"
            onClick={() => setIsSubmitModalOpen(true)}
            isLoading={isSubmitting}
          >
            Review &amp; Submit
          </Button>
        )}
      </footer>

      {/* Submit Confirmation Modal */}
      <Modal
        isOpen={isSubmitModalOpen}
        onClose={() => setIsSubmitModalOpen(false)}
        title="Submit Assessment?"
        footer={
          <div style={{ display: "flex", justifyContent: "flex-end", gap: "var(--space-2)" }}>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsSubmitModalOpen(false)}
              disabled={isSubmitting}
            >
              Continue Editing
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={handleSubmit}
              isLoading={isSubmitting}
            >
              Confirm Submit
            </Button>
          </div>
        }
      >
        <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-3)", fontSize: "var(--font-size-sm)" }}>
          <p style={{ margin: 0 }}>
            You have answered <strong>{answeredCount}</strong> of{" "}
            <strong>{questions.length}</strong> questions.
          </p>
          {unansweredCount > 0 && (
            <div
              style={{
                padding: "var(--space-3)",
                borderRadius: "var(--radius-md)",
                backgroundColor: "rgba(245, 158, 11, 0.1)",
                border: "1px solid rgba(245, 158, 11, 0.3)",
                display: "flex",
                gap: 8,
                alignItems: "center",
              }}
            >
              <AlertTriangle size={16} style={{ color: "#d97706", flexShrink: 0 }} />
              <span>
                You have <strong>{unansweredCount}</strong> unanswered{" "}
                {unansweredCount === 1 ? "question" : "questions"}. Unanswered questions score 0 points.
              </span>
            </div>
          )}
          <p style={{ margin: 0, color: "var(--text-secondary)" }}>
            Once submitted, answers cannot be changed for this attempt.
          </p>
        </div>
      </Modal>

      {/* Abandon Confirmation Modal */}
      <Modal
        isOpen={isAbandonModalOpen}
        onClose={() => setIsAbandonModalOpen(false)}
        title="Abandon Attempt?"
        footer={
          <div style={{ display: "flex", justifyContent: "flex-end", gap: "var(--space-2)" }}>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsAbandonModalOpen(false)}
              disabled={isAbandoning}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={handleAbandon}
              isLoading={isAbandoning}
            >
              Abandon Quiz
            </Button>
          </div>
        }
      >
        <p style={{ margin: 0, fontSize: "var(--font-size-sm)" }}>
          Are you sure you want to abandon this attempt? Abandoned attempts cannot be resumed or scored, and no XP will be awarded. You can start a new attempt later.
        </p>
      </Modal>
    </div>
  );
}
