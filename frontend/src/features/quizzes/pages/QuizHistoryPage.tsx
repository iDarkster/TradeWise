import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowLeft, Award, Play, RotateCcw } from "lucide-react";
import { Badge } from "../../../components/ui/Badge.js";
import { Button } from "../../../components/ui/Button.js";
import { Card } from "../../../components/ui/Card.js";
import { learnerQuizApi } from "../api/learnerQuizApi.js";

export function QuizHistoryPage() {
  const { quizId } = useParams<{ quizId: string }>();
  const navigate = useNavigate();

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["learning", "quiz-history", quizId],
    queryFn: () => learnerQuizApi.getQuizHistory(quizId!),
    enabled: Boolean(quizId),
  });

  const startMutation = useMutation({
    mutationFn: (id: string) => learnerQuizApi.startOrResumeAttempt(id),
    onSuccess: (attempt) => {
      navigate(`/learning/quizzes/${attempt.quizId}/attempt/${attempt.id}`);
    },
  });

  if (isLoading) {
    return (
      <div style={{ maxWidth: 880, margin: "0 auto", padding: "var(--space-6) var(--space-4)" }}>
        <p>Loading attempt history...</p>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div style={{ maxWidth: 880, margin: "0 auto", padding: "var(--space-6) var(--space-4)" }}>
        <p style={{ color: "var(--p-red-500)" }}>
          {(error as Error)?.message || "Could not load attempt history."}
        </p>
        <Link to="/learning">
          <Button variant="outline" size="sm">Back to Curriculum</Button>
        </Link>
      </div>
    );
  }

  const { quiz, bestScore, latestScore, hasPassed, xpEarnedForLesson, xpAmountEarned, attempts } = data;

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
          to={`/learning/lessons/${quiz.lessonId}`}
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
          <span>Back to Lesson</span>
        </Link>
      </nav>

      <Card
        title={`Attempt History: ${quiz.title}`}
        subtitle={`Passing score: ${quiz.passingScore}%`}
      >
        <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-4)", marginBottom: "var(--space-5)", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", gap: "var(--space-4)", flexWrap: "wrap", fontSize: "var(--font-size-sm)" }}>
            <span>Status: <Badge variant={hasPassed ? "success" : "neutral"}>{hasPassed ? "Passed" : "Not Passed"}</Badge></span>
            <span>Best Score: <strong>{bestScore !== null ? `${bestScore}%` : "—"}</strong></span>
            <span>Latest Score: <strong>{latestScore !== null ? `${latestScore}%` : "—"}</strong></span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
              <Award size={14} />
              {xpEarnedForLesson ? `${xpAmountEarned} XP Earned` : "0 XP Earned"}
            </span>
          </div>

          {quiz.isCurrent && quiz.status === "PUBLISHED" && (
            <Button
              variant="primary"
              size="sm"
              onClick={() => startMutation.mutate(quiz.id)}
              isLoading={startMutation.isPending}
            >
              <RotateCcw size={14} style={{ marginRight: 6 }} />
              New Attempt
            </Button>
          )}
        </div>

        {attempts.length === 0 ? (
          <p style={{ color: "var(--text-secondary)" }}>No attempts recorded yet.</p>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "var(--font-size-sm)", textAlign: "left" }}>
              <thead>
                <tr style={{ borderBottom: "1px solid var(--border-subtle)", color: "var(--text-secondary)" }}>
                  <th style={{ padding: "var(--space-3)" }}>Started</th>
                  <th style={{ padding: "var(--space-3)" }}>Status</th>
                  <th style={{ padding: "var(--space-3)" }}>Score</th>
                  <th style={{ padding: "var(--space-3)" }}>XP</th>
                  <th style={{ padding: "var(--space-3)", textAlign: "right" }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {attempts.map((a) => (
                  <tr key={a.id} style={{ borderBottom: "1px solid var(--border-subtle)" }}>
                    <td style={{ padding: "var(--space-3)" }}>
                      {new Date(a.startedAt).toLocaleString()}
                    </td>
                    <td style={{ padding: "var(--space-3)" }}>
                      <Badge
                        variant={
                          a.status === "SUBMITTED"
                            ? a.passed
                              ? "success"
                              : "danger"
                            : a.status === "IN_PROGRESS"
                            ? "warning"
                            : "neutral"
                        }
                      >
                        {a.status === "SUBMITTED"
                          ? a.passed
                            ? "PASSED"
                            : "FAILED"
                          : a.status}
                      </Badge>
                    </td>
                    <td style={{ padding: "var(--space-3)" }}>
                      {a.score !== null ? `${a.score}% (${a.earnedPoints}/${a.totalPoints})` : "—"}
                    </td>
                    <td style={{ padding: "var(--space-3)" }}>
                      {a.xpAwarded > 0 ? `+${a.xpAwarded} XP` : "0"}
                    </td>
                    <td style={{ padding: "var(--space-3)", textAlign: "right" }}>
                      {a.status === "SUBMITTED" && (
                        <Link to={`/learning/attempts/${a.id}/results`}>
                          <Button variant="outline" size="sm">View Results</Button>
                        </Link>
                      )}
                      {a.status === "IN_PROGRESS" && (
                        <Link to={`/learning/quizzes/${quiz.id}/attempt/${a.id}`}>
                          <Button variant="primary" size="sm">
                            <Play size={14} style={{ marginRight: 4 }} />
                            Resume
                          </Button>
                        </Link>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
