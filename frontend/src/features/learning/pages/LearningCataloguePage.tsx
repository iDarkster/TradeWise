import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { BookOpen, CheckCircle, RotateCcw } from "lucide-react";
import { Badge } from "../../../components/ui/Badge.js";
import { Button } from "../../../components/ui/Button.js";
import { Input } from "../../../components/ui/Input.js";
import { learningApi } from "../api/learningApi.js";
import { ProgressCard } from "../components/ProgressCard.js";
import type { LearnerCatalogueQuery } from "../../../types/learning.js";
import styles from "./LearningCataloguePage.module.css";

export function LearningCataloguePage() {
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<"orderIndex" | "title" | "publishedAt">("orderIndex");

  const queryParams: LearnerCatalogueQuery = {
    page: 1,
    limit: 50,
    search: search.trim() || undefined,
    sortBy,
    order: sortBy === "title" ? "asc" : "asc",
  };

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["learning", "catalogue", queryParams],
    queryFn: () => learningApi.getCatalogue(queryParams),
  });

  const modules = data?.modules ?? [];

  return (
    <div className={styles.container}>
      <header className={styles.hero}>
        <h1 className={styles.title}>Trading Curriculum</h1>
        <p className={styles.subtitle}>
          Master trading fundamentals, candlestick patterns, and market mechanics with step-by-step interactive lessons.
        </p>
      </header>

      <ProgressCard />

      <section className={styles.toolbar} aria-label="Curriculum filters">
        <div className={styles.searchBox}>
          <Input
            placeholder="Search modules or concepts..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search modules"
          />
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
          <label htmlFor="sort-select" style={{ fontSize: "var(--font-size-sm)", color: "var(--text-secondary)" }}>
            Sort by:
          </label>
          <select
            id="sort-select"
            className={styles.sortSelect}
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as "orderIndex" | "title" | "publishedAt")}
          >
            <option value="orderIndex">Curriculum Order</option>
            <option value="title">Alphabetical (Title)</option>
            <option value="publishedAt">Recently Published</option>
          </select>
        </div>
      </section>

      {isLoading && (
        <div className={styles.emptyState}>
          <p className={styles.emptyText}>Loading curriculum modules...</p>
        </div>
      )}

      {isError && (
        <div className={styles.emptyState}>
          <div className={styles.emptyTitle}>Could not load modules</div>
          <p className={styles.emptyText}>
            {(error as Error)?.message || "An unexpected error occurred while fetching modules."}
          </p>
        </div>
      )}

      {!isLoading && !isError && modules.length === 0 && (
        <div className={styles.emptyState}>
          <div className={styles.emptyTitle}>No modules found</div>
          <p className={styles.emptyText}>
            {search
              ? `No curriculum modules matched your search "${search}".`
              : "No published learning modules are currently available."}
          </p>
          {search && (
            <Button variant="outline" size="sm" onClick={() => setSearch("")}>
              <RotateCcw size={14} style={{ marginRight: 6 }} />
              Clear Search
            </Button>
          )}
        </div>
      )}

      {!isLoading && !isError && modules.length > 0 && (
        <div className={styles.grid}>
          {modules.map((m, index) => {
            const hasCompletedAll =
              m.completedLessonCount !== undefined &&
              m.lessonCount > 0 &&
              m.completedLessonCount >= m.lessonCount;

            return (
              <Link
                key={m.id}
                to={`/learning/modules/${m.slug || m.id}`}
                className={styles.moduleCardLink}
                aria-label={`${m.title}, ${m.lessonCount} lessons`}
              >
                <article className={styles.moduleCard}>
                  <div>
                    <div className={styles.cardHeader}>
                      <span className={styles.moduleIndexBadge}>
                        Module {index + 1}
                      </span>
                      {hasCompletedAll && (
                        <Badge variant="success">
                          <CheckCircle size={12} style={{ marginRight: 4 }} />
                          Completed
                        </Badge>
                      )}
                    </div>
                    <div className={styles.cardBody}>
                      <h2 className={styles.moduleTitle}>{m.title}</h2>
                      {m.description && (
                        <p className={styles.moduleDescription}>{m.description}</p>
                      )}
                    </div>
                  </div>

                  <div className={styles.cardFooter}>
                    <span className={styles.lessonCount}>
                      <BookOpen size={14} />
                      {m.lessonCount} {m.lessonCount === 1 ? "lesson" : "lessons"}
                    </span>
                    {m.completedLessonCount !== undefined && (
                      <span className={styles.progressInfo}>
                        {m.completedLessonCount} / {m.lessonCount} completed
                      </span>
                    )}
                  </div>
                </article>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
