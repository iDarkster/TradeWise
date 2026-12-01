import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle,
  Clock,
  Home,
} from "lucide-react";
import { Badge } from "../../../components/ui/Badge.js";
import { Button } from "../../../components/ui/Button.js";
import { learningApi } from "../api/learningApi.js";
import { ContentBlockRenderer } from "../components/ContentBlockRenderer.js";
import { LessonQuizCard } from "../../quizzes/components/LessonQuizCard.js";
import styles from "./LessonPage.module.css";

export function LessonPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const {
    data: lesson,
    isLoading: isLessonLoading,
    isError: isLessonError,
    error: lessonError,
  } = useQuery({
    queryKey: ["learning", "lesson", id],
    queryFn: () => learningApi.getLessonDetail(id!),
    enabled: Boolean(id),
  });

  const moduleId = lesson?.module.id;

  const { data: moduleData } = useQuery({
    queryKey: ["learning", "module", moduleId],
    queryFn: () => learningApi.getModuleDetail(moduleId!),
    enabled: Boolean(moduleId),
  });

  const completeMutation = useMutation({
    mutationFn: () => learningApi.completeLesson(id!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["learning", "lesson", id] });
      queryClient.invalidateQueries({ queryKey: ["learning", "module"] });
      queryClient.invalidateQueries({ queryKey: ["learning", "catalogue"] });
      queryClient.invalidateQueries({ queryKey: ["learning", "progress-overview"] });
      queryClient.invalidateQueries({ queryKey: ["learning", "resume"] });
    },
  });

  if (isLessonLoading) {
    return (
      <div className={styles.container}>
        <p>Loading lesson content...</p>
      </div>
    );
  }

  if (isLessonError || !lesson) {
    return (
      <div className={styles.container}>
        <div style={{ marginBottom: "var(--space-4)" }}>
          <Link to="/learning" className={styles.breadcrumbLink}>
            &larr; Back to Curriculum
          </Link>
        </div>
        <div className={styles.lessonHeader}>
          <h1 className={styles.title}>Lesson Unavailable</h1>
          <p className={styles.summary}>
            {(lessonError as Error)?.message ||
              "This lesson is either not published, does not exist, or requires login to view."}
          </p>
          <Button variant="primary" size="sm" onClick={() => navigate("/learning")}>
            Browse Curriculum
          </Button>
        </div>
      </div>
    );
  }

  const moduleLessons = moduleData?.lessons ?? [];
  const currentIndex = moduleLessons.findIndex((l) => l.id === lesson.id);
  const prevLesson = currentIndex > 0 ? moduleLessons[currentIndex - 1] : null;
  const nextLesson =
    currentIndex >= 0 && currentIndex < moduleLessons.length - 1
      ? moduleLessons[currentIndex + 1]
      : null;

  const isCompleted = Boolean(lesson.isCompleted);

  return (
    <article className={styles.container}>
      <nav aria-label="Breadcrumb" className={styles.breadcrumbs}>
        <Link to="/learning" className={styles.breadcrumbLink}>
          <Home size={14} style={{ marginRight: 4 }} />
          Curriculum
        </Link>
        <span>&rsaquo;</span>
        <Link
          to={`/learning/modules/${lesson.module.slug || lesson.module.id}`}
          className={styles.breadcrumbLink}
        >
          {lesson.module.title}
        </Link>
        <span>&rsaquo;</span>
        <span className={styles.breadcrumbCurrent}>{lesson.title}</span>
      </nav>

      <header className={styles.lessonHeader}>
        <div className={styles.titleRow}>
          <h1 className={styles.title}>{lesson.title}</h1>
          {isCompleted && (
            <Badge variant="success">
              <CheckCircle size={14} style={{ marginRight: 4 }} />
              Completed
            </Badge>
          )}
        </div>

        {lesson.summary && <p className={styles.summary}>{lesson.summary}</p>}

        <div className={styles.metaRow}>
          {lesson.durationMinutes && (
            <div className={styles.metaItem}>
              <Clock size={14} />
              <span>{lesson.durationMinutes} min read</span>
            </div>
          )}
        </div>
      </header>

      <section className={styles.contentBlocksArea} aria-label="Lesson content">
        {lesson.contentBlocks.length === 0 ? (
          <p style={{ color: "var(--text-secondary)" }}>
            This lesson has no published content blocks yet.
          </p>
        ) : (
          lesson.contentBlocks.map((block) => (
            <ContentBlockRenderer
              key={block.id}
              type={block.type}
              markdownContent={block.markdownContent}
              config={block.config}
              scenarioId={block.scenarioId}
              lessonId={lesson.id}
            />
          ))
        )}
      </section>

      <footer className={styles.footerNav} aria-label="Lesson navigation and completion">
        <div>
          {prevLesson ? (
            <Link to={`/learning/lessons/${prevLesson.id}`}>
              <Button variant="outline" size="sm">
                <ArrowLeft size={14} style={{ marginRight: 6 }} />
                Previous: {prevLesson.title}
              </Button>
            </Link>
          ) : (
            <Link to={`/learning/modules/${lesson.module.slug || lesson.module.id}`}>
              <Button variant="outline" size="sm">
                <ArrowLeft size={14} style={{ marginRight: 6 }} />
                Module Overview
              </Button>
            </Link>
          )}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "var(--space-3)" }}>
          {isCompleted ? (
            <div className={styles.completionFeedback}>
              <CheckCircle size={18} />
              <span>Lesson Completed</span>
            </div>
          ) : (
            <Button
              variant="primary"
              size="sm"
              onClick={() => completeMutation.mutate()}
              isLoading={completeMutation.isPending}
            >
              <CheckCircle size={14} style={{ marginRight: 6 }} />
              Mark as Complete
            </Button>
          )}

          {nextLesson ? (
            <Link to={`/learning/lessons/${nextLesson.id}`}>
              <Button variant="primary" size="sm">
                Next: {nextLesson.title}
                <ArrowRight size={14} style={{ marginLeft: 6 }} />
              </Button>
            </Link>
          ) : (
            <Link to={`/learning/modules/${lesson.module.slug || lesson.module.id}`}>
              <Button variant="outline" size="sm">
                Finish Module
                <ArrowRight size={14} style={{ marginLeft: 6 }} />
              </Button>
            </Link>
          )}
        </div>
      </footer>

      <LessonQuizCard lessonId={lesson.id} />
    </article>
  );
}
