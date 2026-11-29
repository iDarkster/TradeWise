import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  BookOpen,
  CheckCircle,
  Clock,
  Play,
} from "lucide-react";
import { Badge } from "../../../components/ui/Badge.js";
import { Button } from "../../../components/ui/Button.js";
import { learningApi } from "../api/learningApi.js";
import styles from "./ModuleDetailPage.module.css";

export function ModuleDetailPage() {
  const { idOrSlug } = useParams<{ idOrSlug: string }>();

  const { data: moduleData, isLoading, isError, error } = useQuery({
    queryKey: ["learning", "module", idOrSlug],
    queryFn: () => learningApi.getModuleDetail(idOrSlug!),
    enabled: Boolean(idOrSlug),
  });

  if (isLoading) {
    return (
      <div className={styles.container}>
        <p>Loading module curriculum...</p>
      </div>
    );
  }

  if (isError || !moduleData) {
    return (
      <div className={styles.container}>
        <Link to="/learning" className={styles.backLink}>
          <ArrowLeft size={16} />
          <span>Back to Curriculum</span>
        </Link>
        <div className={styles.headerCard}>
          <h1 className={styles.title}>Module Not Found</h1>
          <p className={styles.description}>
            {(error as Error)?.message || "The requested module could not be found or is not published."}
          </p>
        </div>
      </div>
    );
  }

  const { lessons, totalLessons, completedLessons } = moduleData;
  const isAllCompleted =
    completedLessons !== undefined &&
    totalLessons > 0 &&
    completedLessons >= totalLessons;

  const firstIncompleteLesson = lessons.find((l) => !l.isCompleted) || lessons[0];

  return (
    <div className={styles.container}>
      <nav aria-label="Breadcrumb">
        <Link to="/learning" className={styles.backLink}>
          <ArrowLeft size={16} />
          <span>Back to Curriculum</span>
        </Link>
      </nav>

      <header className={styles.headerCard}>
        <div className={styles.titleRow}>
          <div>
            <h1 className={styles.title}>{moduleData.title}</h1>
          </div>
          {isAllCompleted && (
            <Badge variant="success">
              <CheckCircle size={14} style={{ marginRight: 4 }} />
              Module Completed
            </Badge>
          )}
        </div>

        {moduleData.description && (
          <p className={styles.description}>{moduleData.description}</p>
        )}

        <div className={styles.statsBar}>
          <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <BookOpen size={16} />
            {totalLessons} {totalLessons === 1 ? "lesson" : "lessons"}
          </span>

          {completedLessons !== undefined && (
            <span>
              {completedLessons} of {totalLessons} completed
            </span>
          )}

          {firstIncompleteLesson && (
            <div style={{ marginLeft: "auto" }}>
              <Link to={`/learning/lessons/${firstIncompleteLesson.id}`}>
                <Button variant="primary" size="sm">
                  <Play size={14} style={{ marginRight: 6 }} />
                  {completedLessons && completedLessons > 0 ? "Continue Learning" : "Start Module"}
                </Button>
              </Link>
            </div>
          )}
        </div>
      </header>

      <section aria-labelledby="syllabus-heading">
        <h2 id="syllabus-heading" className={styles.syllabusTitle}>
          Lessons in this Module
        </h2>

        {lessons.length === 0 ? (
          <div className={styles.headerCard}>
            <p className={styles.description}>
              No lessons have been published in this module yet.
            </p>
          </div>
        ) : (
          <div className={styles.lessonList}>
            {lessons.map((lesson, idx) => {
              const isCompleted = Boolean(lesson.isCompleted);

              return (
                <Link
                  key={lesson.id}
                  to={`/learning/lessons/${lesson.id}`}
                  className={styles.lessonCard}
                  aria-label={`${lesson.title}, ${isCompleted ? "Completed" : "Incomplete"}`}
                >
                  <div className={styles.lessonLeft}>
                    <div
                      className={[
                        styles.lessonIndex,
                        isCompleted ? styles.completedIndex : "",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {isCompleted ? <CheckCircle size={16} /> : idx + 1}
                    </div>
                    <div className={styles.lessonInfo}>
                      <h3 className={styles.lessonTitle}>{lesson.title}</h3>
                      {lesson.summary && (
                        <p className={styles.lessonSummary}>{lesson.summary}</p>
                      )}
                    </div>
                  </div>

                  <div className={styles.lessonRight}>
                    {lesson.durationMinutes && (
                      <span className={styles.durationBadge}>
                        <Clock size={12} />
                        {lesson.durationMinutes} min
                      </span>
                    )}

                    {isCompleted ? (
                      <Badge variant="success">Completed</Badge>
                    ) : (
                      <Badge variant="neutral">Start</Badge>
                    )}
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
