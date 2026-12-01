import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  Award,
  CheckCircle,
  Clock,
  History,
  RotateCcw,
  XCircle,
} from "lucide-react";
import { Badge } from "../../../components/ui/Badge.js";
import { Button } from "../../../components/ui/Button.js";
import { learnerQuizApi } from "../api/learnerQuizApi.js";

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

export function QuizResultsPage() {
  const { attemptId } = useParams<{ attemptId: string }>();
  const navigate = useNavigate();

  const { data: result, isLoading, isError, error } = useQuery({
    queryKey: ["learning", "attempt-results", attemptId],
    queryFn: () => learnerQuizApi.getAttemptResults(attemptId!),
    enabled: Boolean(attemptId),
  });

  const retakeMutation = useMutation({
    mutationFn: (quizId: string) => learnerQuizApi.startOrResumeAttempt(quizId),
    onSuccess: (attempt) => {
      navigate(`/learning/quizzes/${attempt.quizId}/attempt/${attempt.id}`);
    },
  });

  if (isLoading) {
    return (
      <div style={{ maxWidth: 880, margin: "0 auto", padding: "var(--space-6) var(--space-4)" }}>
        <p>Loading assessment results...</p>
      </div>
    );
  }

  if (isError || !result) {
    return (
      <div style={{ maxWidth: 880, margin: "0 auto", padding: "var(--space-6) var(--space-4)" }}>
        <h1>Results Unavailable</h1>
        <p style={{ color: "var(--p-red-500)" }}>
          {(error as Error)?.message || "Could not load attempt results."}
        </p>
        <Link to="/learning">
          <Button variant="outline" size="sm">Back to Curriculum</Button>
        </Link>
      </div>
    );
  }

  return (
    <div
      style={{
        maxWidth: 880,
        margin: "0 auto",
        padding: "var(--space-6) var(--space-4)",
        display: "flex",
        flexDirection: "column",
        gap: "var(--space-5)",
      }}
    >
      <nav aria-label="Breadcrumb">
        <Link
          to={`/learning/lessons/${result.lesson.id}`}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            fontSize: "var(--font-size-sm)",
            color: "var(--text-secondary)",
            textDecoration: "none",
          }}
        >
          <ArrowLeft size={16} />
          <span>Back to Lesson: {result.lesson.title}</span>
        </Link>
      </nav>

      {/* Summary Banner */}
      <header
        style={{
          padding: "var(--space-6)",
          borderRadius: "var(--radius-lg)",
          border: result.passed
            ? "1px solid var(--p-green-500)"
            : "1px solid rgba(239, 68, 68, 0.4)",
          backgroundColor: "var(--bg-surface)",
          display: "flex",
          flexDirection: "column",
          gap: "var(--space-4)",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "var(--space-3)" }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <h1 style={{ margin: 0, fontSize: "var(--font-size-2xl)" }}>{result.quizTitle}</h1>
              <Badge variant={result.passed ? "success" : "danger"}>
                {result.passed ? "PASSED" : "NOT PASSED"}
              </Badge>
              <Badge variant="neutral">Attempt #{result.attemptNumber}</Badge>
              {result.autoSubmitted && (
                <Badge variant="warning">Auto-Submitted on Expiry</Badge>
              )}
            </div>
            <p style={{ margin: "var(--space-2) 0 0 0", color: "var(--text-secondary)", fontSize: "var(--font-size-sm)" }}>
              Passing threshold: {result.passingScore}%
            </p>
          </div>

          <div style={{ textAlign: "right" }}>
            <div style={{ fontSize: "2rem", fontWeight: 700, color: result.passed ? "var(--p-green-500)" : "var(--p-red-500)" }}>
              {result.score}%
            </div>
            <div style={{ fontSize: "var(--font-size-xs)", color: "var(--text-secondary)" }}>
              {result.earnedPoints} / {result.totalPoints} points
            </div>
          </div>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-4)", fontSize: "var(--font-size-sm)", color: "var(--text-secondary)" }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <Clock size={14} />
            Time taken: {formatDuration(result.durationTakenSeconds)}
          </span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <Award size={14} />
            {result.xpAwardedForAttempt > 0
              ? `+${result.xpAwardedForAttempt} XP awarded!`
              : result.xpEarnedForLesson
              ? "Lesson XP already earned previously"
              : "0 XP awarded"}
          </span>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-3)" }}>
          {result.isCurrentQuiz && (
            <Button
              variant="primary"
              size="sm"
              onClick={() => retakeMutation.mutate(result.quizId)}
              isLoading={retakeMutation.isPending}
            >
              <RotateCcw size={14} style={{ marginRight: 6 }} />
              Retake Quiz
            </Button>
          )}
          <Link to={`/learning/quizzes/${result.quizId}/history`}>
            <Button variant="outline" size="sm">
              <History size={14} style={{ marginRight: 6 }} />
              Attempt History
            </Button>
          </Link>
          <Link to={`/learning/lessons/${result.lesson.id}`}>
            <Button variant="outline" size="sm">
              Return to Lesson
            </Button>
          </Link>
        </div>
      </header>

      {/* Question-by-Question Review */}
      <section aria-label="Question review" style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
        <h2 style={{ margin: 0, fontSize: "var(--font-size-xl)" }}>Question Review</h2>

        {result.questions.map((q, idx) => (
          <div
            key={q.id}
            style={{
              padding: "var(--space-5)",
              borderRadius: "var(--radius-lg)",
              border: "1px solid var(--border-subtle)",
              backgroundColor: "var(--bg-surface)",
              display: "flex",
              flexDirection: "column",
              gap: "var(--space-3)",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                {q.isCorrect ? (
                  <CheckCircle size={18} style={{ color: "var(--p-green-500)" }} />
                ) : (
                  <XCircle size={18} style={{ color: "var(--p-red-500)" }} />
                )}
                <strong>Question {idx + 1}</strong>
              </div>
              <Badge variant={q.isCorrect ? "success" : "danger"}>
                {q.pointsEarned} / {q.points} pts
              </Badge>
            </div>

            <div style={{ fontWeight: 600 }}>{q.questionText}</div>

            <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
              {q.options.map((opt, optIdx) => {
                const isSelected = q.selectedOptionId === opt.id;
                const isCorrect = opt.isCorrect;

                let borderColor = "var(--border-subtle)";
                let bg = "transparent";
                if (isCorrect) {
                  borderColor = "var(--p-green-500)";
                  bg = "rgba(0, 179, 134, 0.08)";
                } else if (isSelected && !isCorrect) {
                  borderColor = "var(--p-red-500)";
                  bg = "rgba(239, 68, 68, 0.08)";
                }

                return (
                  <div
                    key={opt.id}
                    style={{
                      padding: "var(--space-2) var(--space-3)",
                      borderRadius: "var(--radius-sm)",
                      border: `1px solid ${borderColor}`,
                      backgroundColor: bg,
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      fontSize: "var(--font-size-sm)",
                    }}
                  >
                    <span>
                      <strong>{String.fromCharCode(65 + optIdx)}.</strong> {opt.optionText}
                    </span>
                    <div style={{ display: "flex", gap: 6 }}>
                      {isSelected && <Badge variant="neutral">Your Answer</Badge>}
                      {isCorrect && <Badge variant="success">Correct</Badge>}
                    </div>
                  </div>
                );
              })}
            </div>

            {q.selectedOptionId === null && (
              <div style={{ fontSize: "var(--font-size-xs)", color: "var(--p-red-500)" }}>
                Unanswered (0 points)
              </div>
            )}

            {q.explanation && (
              <div
                style={{
                  padding: "var(--space-3)",
                  borderRadius: "var(--radius-md)",
                  backgroundColor: "rgba(59, 130, 246, 0.06)",
                  fontSize: "var(--font-size-sm)",
                  color: "var(--text-secondary)",
                }}
              >
                <strong>Explanation:</strong> {q.explanation}
              </div>
            )}
          </div>
        ))}
      </section>
    </div>
  );
}
