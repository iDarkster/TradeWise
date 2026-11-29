import { useState } from "react";
import { Badge } from "../../../components/ui/Badge.js";
import { Button } from "../../../components/ui/Button.js";
import { Modal } from "../../../components/ui/Modal.js";
import type { AdminModuleDetailLesson } from "../../../types/learning.js";
import styles from "./PublishModuleModal.module.css";

interface PublishModuleModalProps {
  isOpen: boolean;
  onClose: () => void;
  moduleTitle: string;
  lessons: AdminModuleDetailLesson[];
  onConfirm: (initialLessonIds: string[]) => Promise<void>;
  isSubmitting?: boolean;
}

export function PublishModuleModal({
  isOpen,
  onClose,
  moduleTitle,
  lessons,
  onConfirm,
  isSubmitting = false,
}: PublishModuleModalProps) {
  const publishedLessons = lessons.filter((l) => l.status === "PUBLISHED");
  const draftLessons = lessons.filter((l) => l.status === "DRAFT");

  // If there are already published lessons in this module (e.g. re-publishing after unpublish),
  // initialLessonIds is not strictly required by backend, but if no published lessons exist,
  // at least one lesson must be selected.
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    draftLessons.length > 0 ? [draftLessons[0].id] : [],
  );
  const [error, setError] = useState<string | null>(null);

  const toggleLesson = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
    setError(null);
  };

  const handlePublish = async () => {
    if (publishedLessons.length === 0 && selectedIds.length === 0) {
      setError("You must select at least one lesson to publish simultaneously with this module.");
      return;
    }

    try {
      await onConfirm(selectedIds);
      onClose();
    } catch (err) {
      setError((err as Error)?.message || "Failed to publish module.");
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Publish Module: "${moduleTitle}"`}
      footer={
        <div style={{ display: "flex", justifyContent: "flex-end", gap: "var(--space-3)" }}>
          <Button variant="outline" size="sm" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={handlePublish}
            isLoading={isSubmitting}
            disabled={publishedLessons.length === 0 && selectedIds.length === 0}
          >
            Confirm &amp; Publish
          </Button>
        </div>
      }
    >
      <div className={styles.container}>
        <p className={styles.description}>
          Publishing makes this module visible to all learners in the public curriculum.
        </p>

        {publishedLessons.length > 0 ? (
          <div className={styles.noticeBox}>
            This module currently has <strong>{publishedLessons.length}</strong> published lesson(s).
            You can optionally choose additional draft lessons to publish at the same time.
          </div>
        ) : (
          <div className={styles.noticeBox}>
            <strong>Circular Publishing Invariant:</strong> A module must contain at least one published lesson.
            Select the lesson(s) below to atomically publish along with this module.
          </div>
        )}

        {draftLessons.length > 0 && (
          <div>
            <label style={{ fontSize: "var(--font-size-xs)", fontWeight: 600, color: "var(--text-secondary)", marginBottom: 6, display: "block" }}>
              Select draft lessons to publish:
            </label>
            <div className={styles.lessonList}>
              {draftLessons.map((l) => {
                const isChecked = selectedIds.includes(l.id);
                return (
                  <label key={l.id} className={styles.lessonItem}>
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => toggleLesson(l.id)}
                      className={styles.checkbox}
                    />
                    <span className={styles.lessonTitle}>{l.title}</span>
                    <Badge variant="neutral">DRAFT</Badge>
                  </label>
                );
              })}
            </div>
          </div>
        )}

        {draftLessons.length === 0 && publishedLessons.length === 0 && (
          <div className={styles.errorText}>
            This module has no lessons. You must create at least one lesson with content before publishing.
          </div>
        )}

        {error && <div className={styles.errorText}>{error}</div>}
      </div>
    </Modal>
  );
}
