import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Award, CheckCircle, Clock, HelpCircle, History, Play } from "lucide-react";
import { Badge } from "../../../components/ui/Badge.js";
import { Button } from "../../../components/ui/Button.js";
import { learnerQuizApi } from "../api/learnerQuizApi.js";
import { QuizStartModal } from "./QuizStartModal.js";
import styles from "./LessonQuizCard.module.css";

interface LessonQuizCardProps {
  lessonId: string;
}

export function LessonQuizCard({ lessonId }: LessonQuizCardProps) {
  const navigate = useNavigate();
  const [isStartModalOpen, setIsStartModalOpen] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ["learning", "lesson-quiz", lessonId],
    queryFn: () => learnerQuizApi.getLessonQuiz(lessonId),
    enabled: Boolean(lessonId),
  });

  const startMutation = useMutation({
    mutationFn: (quizId: string) => learnerQuizApi.startOrResumeAttempt(quizId),
    onSuccess: (attempt) => {
      setIsStartModalOpen(false);
      navigate(`/learning/quizzes/${attempt.quizId}/attempt/${attempt.id}`);
    },
  });

  if (isLoading || !data || !data.quiz) {
    return null;
  }

  const { quiz, learnerSummary } = data;
  const hasActiveAttempt = Boolean(learnerSummary?.activeAttemptId);
  const hasPassed = Boolean(learnerSummary?.hasPassed);

  return (
    <section className={styles.card} aria-label="Lesson assessment">
      <div className={styles.header}>
        <div>
          <div className={styles.titleRow}>
            <HelpCircle size={18} style={{ color: "var(--p-indigo-500)" }} />
            <h2 className={styles.title}>{quiz.title}</h2>
            {hasPassed ? (
              <Badge variant="success">
                <CheckCircle size={12} style={{ marginRight: 4 }} />
                Passed
              </Badge>
            ) : hasActiveAttempt ? (
              <Badge variant="warning">In Progress</Badge>
            ) : (
              <Badge variant="neutral">Assessment</Badge>
            )}
          </div>
          {quiz.description && (
            <p className={styles.description}>{quiz.description}</p>
          )}
        </div>

        {quiz.xpReward > 0 && (
          <Badge variant={learnerSummary?.xpEarnedForLesson ? "success" : "info"}>
            <Award size={12} style={{ marginRight: 4 }} />
            {learnerSummary?.xpEarnedForLesson
              ? `${learnerSummary.xpAmountEarned} XP Earned`
              : `+${quiz.xpReward} XP on Pass`}
          </Badge>
        )}
      </div>

      <div className={styles.metaRow}>
        <span className={styles.metaItem}>
          <HelpCircle size={14} />
          {quiz.questionCount} {quiz.questionCount === 1 ? "question" : "questions"} ({quiz.totalPoints} pts)
        </span>
        <span className={styles.metaItem}>
          <Clock size={14} />
          {Math.round(quiz.timeLimitSeconds / 60)} min limit
        </span>
        <span className={styles.metaItem}>
          Passing score: {quiz.passingScore}%
        </span>
      </div>

      <div className={styles.footer}>
        <div className={styles.stats}>
          {learnerSummary && learnerSummary.attemptCount > 0 ? (
            <>
              <span>Attempts: {learnerSummary.attemptCount}</span>
              {learnerSummary.bestScore !== null && (
                <span>Best: <strong>{learnerSummary.bestScore}%</strong></span>
              )}
              {learnerSummary.latestScore !== null && (
                <span>Latest: {learnerSummary.latestScore}%</span>
              )}
            </>
          ) : (
            <span>No completed attempts yet</span>
          )}
        </div>

        <div className={styles.actions}>
          {learnerSummary && learnerSummary.attemptCount > 0 && (
            <Link to={`/learning/quizzes/${quiz.id}/history`}>
              <Button variant="outline" size="sm">
                <History size={14} style={{ marginRight: 6 }} />
                History
              </Button>
            </Link>
          )}

          {hasActiveAttempt ? (
            <Button
              variant="primary"
              size="sm"
              onClick={() =>
                navigate(
                  `/learning/quizzes/${quiz.id}/attempt/${learnerSummary!.activeAttemptId}`,
                )
              }
            >
              <Play size={14} style={{ marginRight: 6 }} />
              Continue Attempt
            </Button>
          ) : (
            <Button
              variant="primary"
              size="sm"
              onClick={() => setIsStartModalOpen(true)}
            >
              <Play size={14} style={{ marginRight: 6 }} />
              {learnerSummary && learnerSummary.attemptCount > 0
                ? "Retake Quiz"
                : "Start Quiz"}
            </Button>
          )}
        </div>
      </div>

      <QuizStartModal
        isOpen={isStartModalOpen}
        onClose={() => setIsStartModalOpen(false)}
        quiz={quiz}
        xpAlreadyEarned={Boolean(learnerSummary?.xpEarnedForLesson)}
        onConfirmStart={() => startMutation.mutate(quiz.id)}
        isStarting={startMutation.isPending}
        error={startMutation.error ? (startMutation.error as Error).message : null}
      />
    </section>
  );
}
