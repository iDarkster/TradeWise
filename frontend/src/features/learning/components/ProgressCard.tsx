import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Award, Play } from "lucide-react";
import { Badge } from "../../../components/ui/Badge.js";
import { Button } from "../../../components/ui/Button.js";
import { useAuthStore } from "../../../stores/authStore.js";
import { learningApi } from "../api/learningApi.js";
import { learnerQuizApi } from "../../quizzes/api/learnerQuizApi.js";
import styles from "./ProgressCard.module.css";

export function ProgressCard() {
  const { isAuthenticated } = useAuthStore();

  const { data: overview } = useQuery({
    queryKey: ["learning", "progress-overview"],
    queryFn: () => learningApi.getProgressOverview(),
    enabled: isAuthenticated,
  });

  const { data: resume } = useQuery({
    queryKey: ["learning", "resume"],
    queryFn: () => learningApi.getResumeLesson(),
    enabled: isAuthenticated,
  });

  const { data: xpSummary } = useQuery({
    queryKey: ["learning", "xp"],
    queryFn: () => learnerQuizApi.getXpSummary(),
    enabled: isAuthenticated,
  });

  if (!isAuthenticated || !overview || overview.totalPublishedLessons === 0) {
    return null;
  }

  const percentage = Math.round(overview.overallCompletionPercentage);

  return (
    <div className={styles.card} role="region" aria-label="Learning progress summary">
      <div className={styles.left}>
        <div className={styles.titleRow}>
          <Award size={18} style={{ color: "var(--p-green-500)" }} />
          <h3 className={styles.title}>Your Learning Journey</h3>
          {xpSummary && xpSummary.totalXp > 0 && (
            <Badge variant="info">{xpSummary.totalXp} XP</Badge>
          )}
        </div>
        <div className={styles.statsText}>
          {overview.totalCompletedLessons} of {overview.totalPublishedLessons} lessons completed ({percentage}%)
        </div>
        <div className={styles.progressBarTrack} aria-hidden="true">
          <div
            className={styles.progressBarFill}
            style={{ width: `${percentage}%` }}
          />
        </div>
      </div>

      {resume && (
        <div className={styles.right}>
          <div className={styles.resumeInfo}>
            <div className={styles.resumeLabel}>Up Next</div>
            <div className={styles.resumeTitle}>{resume.lesson.title}</div>
          </div>
          <Link to={`/learning/lessons/${resume.lesson.id}`}>
            <Button variant="primary" size="sm">
              <Play size={14} style={{ marginRight: 6 }} />
              Resume
            </Button>
          </Link>
        </div>
      )}
    </div>
  );
}
